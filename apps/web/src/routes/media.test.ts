import { describe, expect, it } from "vitest";
import { fakeStorage, makeTestApp } from "../test/harness.ts";

/** A server with storage, a signed-in owner and a project; `send` posts a testimonial with an uploaded video and photo. */
async function setup() {
  const fake = fakeStorage();
  const t = makeTestApp({}, { storage: fake.storage });
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const send = (project = p) => sendWithFiles(t, fake, project);
  return { t, fake, cookie, p, send };
}

async function sendWithFiles(t: ReturnType<typeof makeTestApp>, fake: ReturnType<typeof fakeStorage>, p: { slug: string }) {
  const slot = async (kind: string, contentType: string, size: number) =>
    ((await (await t.req(`/c/${p.slug}/uploads`, { json: { kind, contentType, size } })).json()) as { key: string }).key;
  const video = await slot("video", "video/webm", 5000);
  const photo = await slot("photo", "image/jpeg", 900);
  fake.put(video, 5000, "video/webm");
  fake.put(photo, 900, "image/jpeg");
  const res = await t.req(`/c/${p.slug}`, { form: { authorName: "Priya", text: "Recorded a video!", consent: "true", videoKey: video, photoKey: photo } });
  expect(res.status).toBe(303);
  return { video, photo };
}

const items = async (t: ReturnType<typeof makeTestApp>, projectId: string, cookie: string) =>
  (await (await t.req(`/api/projects/${projectId}/testimonials`, { cookie })).json()) as { id: string; authorAvatarUrl: string | null }[];

describe("uploaded files are deleted with", () => {
  it("their testimonial, and only theirs", async () => {
    const { t, fake, cookie, p, send } = await setup();
    const first = await send();
    const second = await send();
    const [newest] = await items(t, p.id, cookie);

    expect((await t.req(`/api/testimonials/${newest!.id}`, { method: "DELETE", cookie })).status).toBe(204);
    await t.flush();
    expect(fake.has(second.video) || fake.has(second.photo)).toBe(false);
    expect(fake.has(first.video) && fake.has(first.photo)).toBe(true);
  });

  it("testimonials deleted together", async () => {
    const { t, fake, cookie, p, send } = await setup();
    const a = await send();
    const b = await send();
    const ids = (await items(t, p.id, cookie)).map((i) => i.id);
    const res = await t.req(`/api/projects/${p.id}/testimonials/bulk`, { json: { action: "delete", ids }, cookie });
    expect(((await res.json()) as { changed: number }).changed).toBe(2);
    await t.flush();
    expect([a.video, a.photo, b.video, b.photo].some(fake.has)).toBe(false);
  });

  it("their project", async () => {
    const { t, fake, cookie, p, send } = await setup();
    const files = await send();
    expect((await t.req(`/api/projects/${p.id}`, { method: "DELETE", cookie })).status).toBe(204);
    await t.flush();
    expect(fake.has(files.video) || fake.has(files.photo)).toBe(false);
  });

  it("the account that owns the project, but not a project it only joined", async () => {
    const fake = fakeStorage();
    const t = makeTestApp({}, { storage: fake.storage });
    const cookie = await t.signUp("leaver@example.test");
    const p = await t.createProject(cookie);
    const mine = await sendWithFiles(t, fake, p);

    // Someone else's project, which the leaver joined as an editor and added to.
    const other = await t.signUp();
    const theirs = await t.createProject(other, "their-project");
    const invite = await t.req(`/api/projects/${theirs.id}/members`, { json: { email: "leaver@example.test", role: "editor" }, cookie: other });
    expect(invite.status).toBe(201);
    const { inviteUrl } = (await invite.json()) as { inviteUrl: string };
    expect((await t.req(`/api/invites/${inviteUrl.split("/").pop()}/accept`, { method: "POST", cookie })).status).toBe(200);
    const theirFiles = await sendWithFiles(t, fake, theirs);

    const res = await t.req("/api/auth/delete-user", { json: { password: "password-123456" }, cookie });
    expect(res.status).toBe(200);
    await t.flush();
    expect(fake.has(mine.video) || fake.has(mine.photo)).toBe(false);
    expect(fake.has(theirFiles.video) && fake.has(theirFiles.photo)).toBe(true);
    expect(await items(t, theirs.id, other)).toHaveLength(1);
  });

  it("never another project's file that an imported testimonial points to", async () => {
    const { t, fake, cookie, p, send } = await setup();
    const other = await t.signUp();
    const victim = await t.createProject(other, "victim");
    const theirFiles = await send(victim);

    // An import may carry any https picture address, including one of the victim's uploads.
    const res = await t.req(`/api/projects/${p.id}/import/rows`, {
      json: { rows: [{ authorName: "Mallory", text: "Looks like a real one", authorAvatarUrl: `https://media.test/${theirFiles.photo}` }] },
      cookie,
    });
    expect(res.ok).toBe(true);
    const [imported] = await items(t, p.id, cookie);
    expect(imported!.authorAvatarUrl).toBe(`https://media.test/${theirFiles.photo}`);

    await t.req(`/api/testimonials/${imported!.id}`, { method: "DELETE", cookie });
    await t.req(`/api/projects/${p.id}`, { method: "DELETE", cookie });
    await t.flush();
    expect(fake.has(theirFiles.photo)).toBe(true);
  });
});
