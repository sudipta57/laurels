import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { connection, project } from "@laurels/db";
import type { EmailMessage } from "../email.ts";
import { rekeySecrets } from "../connections.ts";
import { createSecretBox } from "../secrets.ts";
import { fakeStorage, makeTestApp, ORIGIN } from "../test/harness.ts";

/** A pretend S3 bucket at https://s3.test/<bucket>, public at https://pub.test, with switches for what goes wrong. */
function fakeS3(opts: { badKeys?: boolean; notPublic?: boolean; noCors?: boolean } = {}) {
  const objects = new Map<string, { body: string; type: string }>();
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);
    calls.push(`${req.method} ${url.host}${url.pathname}`);
    if (url.host === "pub.test") {
      const o = objects.get(url.pathname.slice(1));
      return o && !opts.notPublic ? new Response(o.body, { headers: { "content-type": o.type } }) : new Response("no", { status: 404 });
    }
    const key = url.pathname.split("/").slice(2).join("/");
    if (req.method === "OPTIONS") {
      return opts.noCors
        ? new Response(null, { status: 403 })
        : new Response(null, { headers: { "access-control-allow-origin": req.headers.get("origin") ?? "", "access-control-allow-methods": "PUT" } });
    }
    const signed = req.headers.get("authorization") ?? url.searchParams.get("X-Amz-Signature");
    if (!signed || opts.badKeys) return new Response("<Error><Code>InvalidAccessKeyId</Code></Error>", { status: 403 });
    if (req.method === "PUT") objects.set(key, { body: await req.text(), type: req.headers.get("content-type") ?? "" });
    if (req.method === "DELETE") objects.delete(key);
    if (req.method === "HEAD") {
      const o = objects.get(key);
      return o ? new Response(null, { headers: { "content-length": String(o.body.length), "content-type": o.type } }) : new Response(null, { status: 404 });
    }
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, objects, calls };
}

const bucket = {
  endpoint: "https://s3.test",
  bucket: "acme-media",
  region: "auto",
  accessKeyId: "AKIA1234567890ABCD",
  secretAccessKey: "secret-secret-secret-secret",
  publicUrl: "https://pub.test",
};

async function setup(env: Record<string, string> = {}, s3 = fakeS3(), server = fakeStorage()) {
  const sent: { via: string; msg: EmailMessage }[] = [];
  const mk = (via: string) => ({ send: async (msg: EmailMessage) => (sent.push({ via, msg }), { ok: true as const }) });
  const t = makeTestApp(
    { EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>", ...env },
    { storage: server.storage, storageFetch: s3.fetchImpl, email: { instance: mk("server"), byo: (key) => mk(`resend:${key}`), byoSes: (c) => mk(`ses:${c.accessKeyId}`) } },
  );
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const api = (path: string, init: Parameters<typeof t.req>[1] = {}) => t.req(`/api/projects/${p.id}/connections${path}`, { cookie, ...init });
  return { t, cookie, p, api, s3, server, sent };
}

type Info = {
  storage: { own: Record<string, unknown> | null; server: boolean; videoCap: number; videosUsed: number; corsRules: unknown[] };
  email: { own: Record<string, unknown> | null; server: boolean; working: boolean; sentThisMonth: number };
  stripe: { connected: boolean };
};

describe("storage connection", () => {
  it("checks the bucket before saving, and never shows the secret again", async () => {
    const { api, s3 } = await setup();
    const res = await api("/storage", { method: "PUT", json: bucket });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { steps: { id: string; ok: boolean }[] };
    expect(body.steps.map((s) => [s.id, s.ok])).toEqual([["write", true], ["publicRead", true], ["uploads", true]]);
    // The test file is written, read publicly, preflighted, then deleted.
    expect(s3.calls.map((c) => c.split(" ")[0])).toEqual(["PUT", "GET", "OPTIONS", "DELETE"]);
    expect(s3.objects.size).toBe(0);

    const info = (await (await api("")).json()) as Info;
    expect(info.storage.own).toMatchObject({ bucket: "acme-media", publicUrl: "https://pub.test", accessKeyId: "••••ABCD" });
    expect(JSON.stringify(info)).not.toContain(bucket.secretAccessKey);
    expect(info.storage.corsRules).toEqual([{ AllowedOrigins: [ORIGIN], AllowedMethods: ["PUT"], AllowedHeaders: ["Content-Type"], MaxAgeSeconds: 3600 }]);

    // Editing without the keys keeps the saved ones; a new secret needs its key ID.
    const again = await api("/storage", { method: "PUT", json: { ...bucket, accessKeyId: "", secretAccessKey: "" } });
    expect(again.status).toBe(200);
    expect((await api("/storage", { method: "PUT", json: { ...bucket, accessKeyId: "" } })).status).toBe(400);
  });

  it("says what to fix: wrong keys, files not public, uploads blocked", async () => {
    for (const [opts, failing] of [
      [{ badKeys: true }, "write"],
      [{ notPublic: true }, "publicRead"],
      [{ noCors: true }, "uploads"],
    ] as const) {
      const { api, t, p } = await setup({}, fakeS3(opts));
      const res = await api("/storage", { method: "PUT", json: bucket });
      expect(res.status).toBe(422);
      const steps = ((await res.json()) as { steps: { id: string; ok: boolean; message: string }[] }).steps;
      expect(steps.find((s) => s.id === failing)).toMatchObject({ ok: false });
      expect(await t.db.select().from(connection).where(eq(connection.projectId, p.id)).get()).toBeUndefined();
    }
  });

  it("allows only public https addresses, and only admins", async () => {
    const { api, t, p } = await setup();
    expect((await api("/storage", { method: "PUT", json: { ...bucket, endpoint: "http://10.0.0.5:9000" } })).status).toBe(400);
    expect((await api("/storage", { method: "PUT", json: { ...bucket, publicUrl: "https://localhost" } })).status).toBe(400);
    expect((await api("/storage", { method: "PUT", json: { ...bucket, secretAccessKey: "" } })).status).toBe(400);

    const other = await t.signUp();
    expect((await t.req(`/api/projects/${p.id}/connections`, { cookie: other })).status).toBe(404);
  });

  it("shows editors what's connected, but not the bucket or key", async () => {
    const { api, t, p, cookie } = await setup();
    await api("/storage", { method: "PUT", json: bucket });
    const res = await t.req(`/api/projects/${p.id}/members`, { json: { email: "ed@example.test", role: "editor" }, cookie });
    const token = ((await res.json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    const ed = await t.signUp("ed@example.test");
    await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: ed });
    const info = (await (await t.req(`/api/projects/${p.id}/connections`, { cookie: ed })).json()) as Info;
    expect(info.storage.own).toEqual({ provider: "s3", checkedAt: expect.any(String) });
    expect(JSON.stringify(info)).not.toContain("acme-media");
    expect(JSON.stringify(info)).not.toContain("ABCD");
    expect((await t.req(`/api/projects/${p.id}/connections/storage`, { method: "PUT", json: bucket, cookie: ed })).status).toBe(403);
  });

  it("sends uploads to the project's own bucket, with no video cap", async () => {
    const server = fakeStorage();
    const { t, p, api, cookie, s3 } = await setup({ VIDEO_UPLOAD_CAP: "1" }, fakeS3(), server);
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { askVideo: true } } }, cookie });

    // On the server's storage, the first video uses the account's one free upload.
    const slot1 = (await (await t.req(`/c/${p.slug}/uploads`, { json: { kind: "video", contentType: "video/webm", size: 1000 } })).json()) as { key: string };
    server.put(slot1.key, 1000, "video/webm");
    const sent = await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Great tool, really.", consent: "true", videoKey: slot1.key } });
    expect(sent.status).toBe(303);
    expect((await (await api("")).json()) as Info).toMatchObject({ storage: { videoCap: 1, videosUsed: 1 } });

    // The cap is reached: no more uploaded videos, and the form offers a link instead.
    expect((await t.req(`/c/${p.slug}/uploads`, { json: { kind: "video", contentType: "video/webm", size: 1000 } })).status).toBe(403);
    expect(await (await t.req(`/c/${p.slug}`)).text()).not.toContain('id="recorder"');
    expect((await t.req(`/c/${p.slug}/uploads`, { json: { kind: "photo", contentType: "image/jpeg", size: 1000 } })).status).toBe(200);

    // With their own bucket, uploads go there and the cap doesn't apply.
    expect((await api("/storage", { method: "PUT", json: bucket })).status).toBe(200);
    const slot2 = (await (await t.req(`/c/${p.slug}/uploads`, { json: { kind: "video", contentType: "video/webm", size: 1000 } })).json()) as { key: string; uploadUrl: string };
    expect(new URL(slot2.uploadUrl).host).toBe("s3.test");
    await s3.fetchImpl(new Request(slot2.uploadUrl, { method: "PUT", headers: { "content-type": "video/webm" }, body: "x".repeat(1000) }));
    const sent2 = await t.req(`/c/${p.slug}`, { form: { authorName: "Bo", text: "Recorded a video for you!", consent: "true", videoKey: slot2.key } });
    expect(sent2.status).toBe(303);
    const items = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { authorName: string; videoUrl: string | null }[];
    expect(items.find((i) => i.authorName === "Bo")?.videoUrl).toBe(`https://pub.test/${slot2.key}`);

    // Disconnecting goes back to the server's storage.
    expect((await api("/storage", { method: "DELETE" })).status).toBe(204);
    expect((await api("/storage", { method: "DELETE" })).status).toBe(404);
  });

  it("deletes a project's uploads from whichever storage holds them", async () => {
    const { t, cookie, p, api, s3, server } = await setup();
    const slot = async (kind: string, contentType: string) =>
      (await (await t.req(`/c/${p.slug}/uploads`, { json: { kind, contentType, size: 500 } })).json()) as { key: string; uploadUrl: string };

    // A photo from before the project had its own bucket, then a video after.
    const photo = await slot("photo", "image/jpeg");
    server.put(photo.key, 500, "image/jpeg");
    expect((await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Great tool, really.", consent: "true", photoKey: photo.key } })).status).toBe(303);
    expect((await api("/storage", { method: "PUT", json: bucket })).status).toBe(200);
    const video = await slot("video", "video/webm");
    await s3.fetchImpl(new Request(video.uploadUrl, { method: "PUT", headers: { "content-type": "video/webm" }, body: "x".repeat(500) }));
    expect((await t.req(`/c/${p.slug}`, { form: { authorName: "Bo", text: "Recorded a video for you!", consent: "true", videoKey: video.key } })).status).toBe(303);
    expect(s3.objects.has(video.key)).toBe(true);

    // The bucket's details go with the project, so the files are worked out first.
    expect((await t.req(`/api/projects/${p.id}`, { method: "DELETE", cookie })).status).toBe(204);
    await t.flush();
    expect(s3.objects.has(video.key)).toBe(false);
    expect(server.has(photo.key)).toBe(false);
  });
});

describe("email connection", () => {
  it("sends with the project's own Resend or SES sender instead of the server's", async () => {
    const { api, sent } = await setup();
    let info = (await (await api("")).json()) as Info;
    expect(info.email).toMatchObject({ own: null, server: true, working: true });

    expect((await api("/email", { method: "PUT", json: { provider: "resend", from: "hi@acme.test" } })).status).toBe(400);
    expect((await api("/email", { method: "PUT", json: { provider: "resend", from: "hi@acme.test", apiKey: "re_1234567890abcd" } })).status).toBe(200);
    info = (await (await api("")).json()) as Info;
    expect(info.email.own).toMatchObject({ provider: "resend", from: "hi@acme.test" });
    expect(JSON.stringify(info)).not.toContain("re_1234567890abcd");

    expect((await api("/email/test", { method: "POST" })).status).toBe(200);
    expect(sent.at(-1)).toMatchObject({ via: "resend:re_1234567890abcd", msg: { from: '"Acme" <hi@acme.test>' } });

    // Changing only the address keeps the key; switching to SES needs SES keys.
    expect((await api("/email", { method: "PUT", json: { provider: "resend", from: "team@acme.test", apiKey: "" } })).status).toBe(200);
    expect((await api("/email", { method: "PUT", json: { provider: "ses", from: "hi@acme.test", region: "eu-west-1", accessKeyId: "AKIAABCDEFGHIJKLMNOP" } })).status).toBe(400);
    expect(
      (await api("/email", { method: "PUT", json: { provider: "ses", from: "hi@acme.test", region: "eu-west-1", accessKeyId: "AKIAABCDEFGHIJKLMNOP", secretAccessKey: "x".repeat(40) } })).status,
    ).toBe(200);
    await api("/email/test", { method: "POST" });
    expect(sent.at(-1)!.via).toBe("ses:AKIAABCDEFGHIJKLMNOP");
    // A new region alone keeps the saved SES keys.
    expect((await api("/email", { method: "PUT", json: { provider: "ses", from: "hi@acme.test", region: "us-east-1" } })).status).toBe(200);
    await api("/email/test", { method: "POST" });
    expect(sent.at(-1)!.via).toBe("ses:AKIAABCDEFGHIJKLMNOP");

    expect((await api("/email", { method: "DELETE" })).status).toBe(204);
    await api("/email/test", { method: "POST" });
    expect(sent.at(-1)!.via).toBe("server");
  });

  it("is deleted with the project", async () => {
    const { api, t, p, cookie } = await setup();
    await api("/email", { method: "PUT", json: { provider: "resend", from: "hi@acme.test", apiKey: "re_1234567890abcd" } });
    expect(await t.db.select().from(connection).where(eq(connection.projectId, p.id)).get()).toBeDefined();
    expect((await t.req(`/api/projects/${p.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await t.db.select().from(connection).where(eq(connection.projectId, p.id)).get()).toBeUndefined();
  });
});

describe("ENCRYPTION_KEY rollout", () => {
  it("moves keys saved with the sign-in secret over to ENCRYPTION_KEY", async () => {
    const { t, p, api } = await setup();
    await api("/email", { method: "PUT", json: { provider: "resend", from: "hi@acme.test", apiKey: "re_1234567890abcd" } });
    const auth = "test-secret-test-secret-test-secret-1234";
    const before = (await t.db.select().from(connection).where(eq(connection.projectId, p.id)).get())!;
    expect(before.secret.startsWith("v1:")).toBe(true);
    await t.db.update(project).set({ stripeWebhookSecret: await createSecretBox(auth).seal("whsec_abcdefghijkl") }).where(eq(project.id, p.id)).run();

    const box = createSecretBox(auth, "an-encryption-key-of-at-least-32-chars!");
    expect(await rekeySecrets(t.db, box)).toBe(2);
    const after = (await t.db.select().from(connection).where(eq(connection.projectId, p.id)).get())!;
    expect(after.secret.startsWith("v2:")).toBe(true);
    expect(await box.open(after.secret)).toBe("re_1234567890abcd");
    expect(await rekeySecrets(t.db, box)).toBe(0);
  });
});
