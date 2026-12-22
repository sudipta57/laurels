import { describe, expect, it } from "vitest";
import { hmacHex } from "../secrets.ts";
import { makeTestApp } from "../test/harness.ts";

type Delivery = { url: string; headers: Record<string, string>; body: string; json: { type: string; testimonial: Record<string, unknown>; project: { slug: string } } };

/** A fake receiver: records every POST and answers with the given statuses in turn (then 200). */
function receiver(statuses: number[] = []) {
  const got: Delivery[] = [];
  const fetchFake = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = String(init?.body ?? "");
    got.push({ url: String(url), headers: init?.headers as Record<string, string>, body, json: JSON.parse(body) });
    return new Response("ok", { status: statuses.shift() ?? 200 });
  }) as typeof fetch;
  return { got, fetchFake };
}

async function setup(statuses: number[] = []) {
  const r = receiver(statuses);
  const t = makeTestApp({}, { webhookFetch: r.fetchFake });
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const add = (json: unknown) => t.req(`/api/projects/${p.id}/webhooks`, { json, cookie });
  return { t, p, cookie, add, ...r };
}

const HOOK = "https://hooks.example.com/catch/1";

describe("webhooks", () => {
  it("show the secret once, never again", async () => {
    const { t, p, cookie, add } = await setup();
    const res = await add({ url: HOOK });
    expect(res.status).toBe(201);
    const made = (await res.json()) as { id: string; secret: string; events: string[] };
    expect(made.secret).toMatch(/^lwhsec_/);
    expect(made.events).toEqual(["testimonial.created", "testimonial.approved"]);
    const list = await (await t.req(`/api/projects/${p.id}/webhooks`, { cookie })).text();
    expect(list).toContain(HOOK);
    expect(list).not.toContain("lwhsec_");
    expect(list).not.toContain(made.secret);
  });

  it("refuse private addresses, plain http and more than five", async () => {
    const { add } = await setup();
    expect((await add({ url: "http://hooks.example.com/x" })).status).toBe(400);
    expect((await add({ url: "https://169.254.169.254/latest" })).status).toBe(400);
    expect((await add({ url: "https://localhost/x" })).status).toBe(400);
    expect((await add({ url: HOOK, events: [] })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await add({ url: `${HOOK}/${i}` })).status).toBe(201);
    expect((await add({ url: `${HOOK}/6` })).status).toBe(400);
  });

  it("send a signed test that the receiver can check", async () => {
    const { t, p, cookie, add, got } = await setup();
    const made = (await (await add({ url: HOOK })).json()) as { id: string; secret: string };
    const res = (await (await t.req(`/api/projects/${p.id}/webhooks/${made.id}/test`, { method: "POST", cookie })).json()) as { ok: boolean; status: string };
    expect(res).toEqual({ ok: true, status: "200" });
    const d = got[0]!;
    expect(d.url).toBe(HOOK);
    expect(d.json.type).toBe("ping");
    const [, ts, sig] = d.headers["Laurels-Signature"]!.match(/^t=(\d+),v1=([0-9a-f]{64})$/)!;
    expect(sig).toBe(await hmacHex(made.secret, `${ts}.${d.body}`));
    const list = (await (await t.req(`/api/projects/${p.id}/webhooks`, { cookie })).json()) as { lastStatus: string }[];
    expect(list[0]!.lastStatus).toBe("200");
  });

  it("tell about new responses and approvals, but not imports", async () => {
    const { t, p, cookie, add, got } = await setup();
    await add({ url: HOOK });
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", authorEmail: "ana@example.test", text: "Love it", rating: "5", consent: "true" } });
    await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "2", feedback: "Too slow" } });
    await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: [{ authorName: "Lee", text: "Imported" }] }, cookie });
    await t.flush();
    // Each delivery signs in the background, so they can arrive in either order.
    const created = got.map((d) => [d.json.type, String(d.json.testimonial.authorName), String(d.json.testimonial.kind)]).sort((a, b) => a[1]!.localeCompare(b[1]!));
    expect(created).toEqual([
      ["testimonial.created", "Ana", "testimonial"],
      ["testimonial.created", "Anonymous", "feedback"],
    ]);
    const ana = got.find((d) => d.json.testimonial.authorName === "Ana")!;
    expect(ana.json.testimonial.authorEmail).toBe("ana@example.test");
    expect(ana.json.project.slug).toBe(p.slug);

    // Approving in the inbox sends testimonial.approved, once.
    const id = ana.json.testimonial.id as string;
    await t.req(`/api/testimonials/${id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    await t.req(`/api/testimonials/${id}`, { method: "PATCH", json: { favourite: true }, cookie });
    await t.flush();
    expect(got.slice(2).map((d) => d.json.type)).toEqual(["testimonial.approved"]);
  });

  it("send only the events chosen, nothing when turned off, and retry once after a server error", async () => {
    const { t, p, cookie, add, got } = await setup([500]);
    const made = (await (await add({ url: HOOK, events: ["testimonial.created"] })).json()) as { id: string };
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { autoApprove: true } } }, cookie });
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Love it", consent: "true" } });
    await t.flush();
    // The first try got a 500, the retry a 200; no approved event was asked for.
    expect(got.map((d) => d.json.type)).toEqual(["testimonial.created", "testimonial.created"]);

    await t.req(`/api/projects/${p.id}/webhooks/${made.id}`, { method: "PATCH", json: { enabled: false }, cookie });
    await t.req(`/c/${p.slug}`, { form: { authorName: "Kim", text: "Also good", consent: "true" } });
    await t.flush();
    expect(got).toHaveLength(2);
  });

  it("are private to the owner and can be deleted", async () => {
    const { t, p, cookie, add } = await setup();
    const made = (await (await add({ url: HOOK })).json()) as { id: string };
    const other = await t.signUp();
    expect((await t.req(`/api/projects/${p.id}/webhooks`, { cookie: other })).status).toBe(404);
    expect((await t.req(`/api/projects/${p.id}/webhooks/${made.id}`, { method: "DELETE", cookie: other })).status).toBe(404);
    expect((await t.req(`/api/projects/${p.id}/webhooks/${made.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect(await (await t.req(`/api/projects/${p.id}/webhooks`, { cookie })).json()).toEqual([]);
  });
});
