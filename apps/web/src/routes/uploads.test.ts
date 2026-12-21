import { describe, expect, it } from "vitest";
import { fakeStorage, makeTestApp } from "../test/harness.ts";

async function setup() {
  const fake = fakeStorage();
  const t = makeTestApp({}, { storage: fake.storage });
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const slot = async (body: unknown) => t.req(`/c/${p.slug}/uploads`, { json: body });
  return { t, fake, cookie, p, slot };
}

const form = { authorName: "Priya", text: "Recorded a video!", consent: "true" };

describe("uploads", () => {
  it("are off without storage", async () => {
    const t = makeTestApp();
    const p = await t.createProject(await t.signUp());
    expect((await t.req(`/c/${p.slug}/uploads`, { json: { kind: "photo", contentType: "image/jpeg", size: 10 } })).status).toBe(404);
    expect(await (await t.req(`/c/${p.slug}`)).text()).not.toContain("collect.js");
  });

  it("show the recorder and photo picker when storage is on", async () => {
    const { t, p } = await setup();
    const html = await (await t.req(`/c/${p.slug}`)).text();
    expect(html).toContain('id="recorder"');
    expect(html).toContain('id="photo-field"');
    expect(html).toContain("/assets/collect.js");
  });

  it("refuse wrong types and oversized files", async () => {
    const { slot } = await setup();
    expect((await slot({ kind: "video", contentType: "video/quicktime", size: 100 })).status).toBe(400);
    expect((await slot({ kind: "photo", contentType: "image/svg+xml", size: 100 })).status).toBe(400);
    expect((await slot({ kind: "video", contentType: "video/webm", size: 31 * 1024 * 1024 })).status).toBe(400);
  });

  it("attach a recorded video and photo after checking storage", async () => {
    const { t, fake, cookie, p, slot } = await setup();
    const video = (await (await slot({ kind: "video", contentType: "video/webm", size: 5000 })).json()) as { key: string; uploadUrl: string };
    const photo = (await (await slot({ kind: "photo", contentType: "image/jpeg", size: 900 })).json()) as { key: string };
    expect(video.key).toMatch(new RegExp(`^${p.id}/video/[0-9a-f-]{36}\\.webm$`));
    expect(video.uploadUrl).toContain("size=5000");

    // Not uploaded yet: the form asks to record again.
    const early = await t.req(`/c/${p.slug}`, { form: { ...form, videoKey: video.key } });
    expect(early.status).toBe(400);
    expect(await early.text()).toContain("didn&#39;t finish uploading");

    fake.put(video.key, 5000, "video/webm");
    fake.put(photo.key, 900, "image/jpeg");
    const ok = await t.req(`/c/${p.slug}`, { form: { ...form, videoKey: video.key, photoKey: photo.key, videoUrl: "https://youtu.be/dQw4w9WgXcQ" } });
    expect(ok.status).toBe(303);

    const [item] = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as Record<string, string>[];
    expect(item!.videoUrl).toBe(`https://media.test/${video.key}`);
    expect(item!.authorAvatarUrl).toBe(`https://media.test/${photo.key}`);
  });

  it("reject another project's file or a file that grew after signing", async () => {
    const { t, fake, p } = await setup();
    const otherKey = "11111111-1111-1111-1111-111111111111/video/0d6f6c1e-4c2b-4f7a-9a59-6a2e2f8f3c11.webm";
    fake.put(otherKey, 100, "video/webm");
    expect((await t.req(`/c/${p.slug}`, { form: { ...form, videoKey: otherKey } })).status).toBe(400);

    const bigKey = `${p.id}/video/0d6f6c1e-4c2b-4f7a-9a59-6a2e2f8f3c11.webm`;
    fake.put(bigKey, 40 * 1024 * 1024, "video/webm");
    expect((await t.req(`/c/${p.slug}`, { form: { ...form, videoKey: bigKey } })).status).toBe(400);
  });
});
