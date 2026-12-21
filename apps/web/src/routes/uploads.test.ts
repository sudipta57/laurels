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
    const html = await (await t.req(`/c/${p.slug}`)).text();
    expect(html).not.toContain('id="recorder"');
    expect(html).not.toContain('id="photo-field"');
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

describe("collection form steps", () => {
  it("renders rating, story and about-you steps that all work without JavaScript", async () => {
    const t = makeTestApp();
    const p = await t.createProject(await t.signUp());
    const html = await (await t.req(`/c/${p.slug}`)).text();
    expect(html.match(/class="step"/g)).toHaveLength(3);
    expect(html).toContain("How was your experience with");
    expect(html).toContain('id="send"');
    expect(html).toContain("/assets/collect.js");
    // Continue buttons stay hidden until the script turns steps on.
    expect(html).toMatch(/<div class="step-nav" hidden(="")?>/);
  });

  it("drops the rating step when ratings are off", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const res = await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { askRating: false } } }, cookie });
    expect(res.status).toBe(200);
    const html = await (await t.req(`/c/${p.slug}`)).text();
    expect(html.match(/class="step"/g)).toHaveLength(2);
    expect(html).not.toContain('name="rating"');
  });

  it("thanks people with share links to the wall", async () => {
    const t = makeTestApp();
    const p = await t.createProject(await t.signUp());
    const html = await (await t.req(`/c/${p.slug}/thanks`)).text();
    expect(html).toContain("https://x.com/intent/post?text=");
    expect(html).toContain(encodeURIComponent(`/w/${p.slug}`));
  });
});

describe("wall page", () => {
  it("shows the average rating and count of approved testimonials", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    for (const rating of ["5", "4"]) {
      await t.req(`/c/${p.slug}`, { form: { text: `Rated ${rating}`, authorName: "A", consent: "true", rating } });
    }
    const items = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string }[];
    for (const i of items) await t.req(`/api/testimonials/${i.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    const html = await (await t.req(`/w/${p.slug}`)).text();
    expect(html).toContain("<b>4.5</b>");
    expect(html).toContain("from 2 testimonials");
  });
});

describe("project settings updates", () => {
  it("change only the fields sent and keep the rest", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { heading: "Tell us everything" } } }, cookie });
    const res = await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { askRating: false } } }, cookie });
    const body = (await res.json()) as { settings: { form: { heading: string; askRating: boolean } } };
    expect(body.settings.form).toMatchObject({ heading: "Tell us everything", askRating: false });
  });

  it("reject invalid values", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const res = await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { wall: { accent: "red" } } }, cookie });
    expect(res.status).toBe(400);
  });
});

describe("private feedback and anonymous testimonials", () => {
  it("never shows feedback on the wall and hides names on anonymous ones", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const { testimonial } = await import("@laurels/db");
    await t.db.insert(testimonial).values([
      { id: crypto.randomUUID(), projectId: p.id, status: "approved", kind: "feedback", authorName: "Grumpy", text: "Private complaint" },
      { id: crypto.randomUUID(), projectId: p.id, status: "approved", anonymous: true, authorName: "Secret Sam", authorCompany: "Hidden Co", authorRole: "CTO", text: "Love it, quietly" },
    ]).run();
    const html = await (await t.req(`/w/${p.slug}`)).text();
    expect(html).not.toContain("Private complaint");
    expect(html).toContain("Love it, quietly");
    expect(html).toContain("Verified customer");
    expect(html).not.toContain("Secret Sam");
    expect(html).not.toContain("Hidden Co");
    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { authorName: string; kind: string }[];
    expect(inbox.map((i) => i.authorName).sort()).toEqual(["Grumpy", "Secret Sam"]);
    expect(inbox.find((i) => i.authorName === "Grumpy")?.kind).toBe("feedback");
  });
});
