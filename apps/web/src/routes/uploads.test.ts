import { describe, expect, it } from "vitest";
import { upload } from "@laurels/db";
import { fakeStorage, makeTestApp } from "../test/harness.ts";
import { UPLOADS_PER_DAY } from "./public.tsx";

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

  it("let each uploaded file go to one testimonial only", async () => {
    const { t, fake, cookie, p, slot } = await setup();
    const photo = (await (await slot({ kind: "photo", contentType: "image/jpeg", size: 900 })).json()) as { key: string };
    fake.put(photo.key, 900, "image/jpeg");
    expect((await t.req(`/c/${p.slug}`, { form: { ...form, photoKey: photo.key } })).status).toBe(303);
    // Sending the same key again doesn't attach that file to a second testimonial.
    const again = await t.req(`/c/${p.slug}`, { form: { ...form, authorName: "Copycat", photoKey: photo.key } });
    expect(again.status).toBe(400);
    // Nor does a file name nobody handed out, even in this project's folder.
    const made = `${p.id}/photo/00000000-0000-4000-8000-000000000000.jpg`;
    fake.put(made, 900, "image/jpeg");
    expect((await t.req(`/c/${p.slug}`, { form: { ...form, authorName: "Maker", photoKey: made } })).status).toBe(400);
    const items = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as unknown[];
    expect(items).toHaveLength(1);
  });

  it("hand out a limited number of upload links per day", async () => {
    const { t, p, slot } = await setup();
    await t.db
      .insert(upload)
      .values(Array.from({ length: UPLOADS_PER_DAY }, (_, i) => ({ key: `${p.id}/photo/${i}.jpg`, projectId: p.id, store: "server" as const })))
      .run();
    expect((await slot({ kind: "photo", contentType: "image/jpeg", size: 900 })).status).toBe(429);
  });

  it("delete files nobody sent with a form after a day", async () => {
    const { t, fake, p, slot } = await setup();
    const used = (await (await slot({ kind: "photo", contentType: "image/jpeg", size: 900 })).json()) as { key: string };
    const unused = (await (await slot({ kind: "photo", contentType: "image/jpeg", size: 900 })).json()) as { key: string };
    fake.put(used.key, 900, "image/jpeg");
    fake.put(unused.key, 900, "image/jpeg");
    expect((await t.req(`/c/${p.slug}`, { form: { ...form, photoKey: used.key } })).status).toBe(303);
    await t.runEmailJob(new Date(Date.now() + 60 * 60 * 1000));
    expect(fake.has(unused.key)).toBe(true);
    await t.runEmailJob(new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(fake.has(unused.key)).toBe(false);
    expect(fake.has(used.key)).toBe(true);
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
    expect(html.match(/class="step"/g)).toHaveLength(4);
    expect(html).toContain('data-step="feedback"');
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
    expect(html).not.toContain('data-step="feedback"');
    expect(html).not.toContain('name="rating"');
  });

  it("thanks people with share links to the wall", async () => {
    const t = makeTestApp();
    const p = await t.createProject(await t.signUp());
    const html = await (await t.req(`/c/${p.slug}/thanks`)).text();
    expect(html).toContain("https://x.com/intent/post?text=");
    expect(html).toContain(encodeURIComponent(`/w/${p.slug}`));
  });

  it("only offer \"See what others said\" once the wall has something on it", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const thanks = async () => (await t.req(`/c/${p.slug}/thanks`)).text();
    expect(await thanks()).not.toContain("See what others said");
    expect(await (await t.req(`/w/${p.slug}`)).text()).toContain("added any testimonials here yet");

    await t.req(`/c/${p.slug}`, { form });
    // Waiting for approval doesn't count: the wall still shows nothing.
    expect(await thanks()).not.toContain("See what others said");
    const [item] = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string }[];
    await t.req(`/api/testimonials/${item!.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    expect(await thanks()).toContain("See what others said");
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

describe("form options", () => {
  async function setup(form: Record<string, unknown>) {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const res = await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form } }, cookie });
    expect(res.status).toBe(200);
    const inbox = async () => (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as Record<string, unknown>[];
    return { t, p, inbox };
  }
  const good = { text: "Really helpful tool", authorName: "Ann", consent: "true" };

  it("stores private feedback without needing a name or consent", async () => {
    const { t, p, inbox } = await setup({});
    const res = await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "2", feedback: "The export was confusing" } });
    expect(res.headers.get("location")).toBe(`/c/${p.slug}/thanks?private=1`);
    const [item] = await inbox();
    expect(item).toMatchObject({ kind: "feedback", authorName: "Anonymous", rating: 2, text: "The export was confusing" });
    expect(await (await t.req(`/c/${p.slug}/thanks?private=1`)).text()).toContain("Only the Acme team will see this");
  });

  it("asks for words in private feedback", async () => {
    const { t, p } = await setup({});
    const res = await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "1", feedback: "" } });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Please write a few words");
  });

  it("saves answers to extra questions and checks required ones", async () => {
    const { t, p, inbox } = await setup({ questions: [{ id: "before", prompt: "What did you use before?", required: true }, { id: "tip", prompt: "Any advice?" }] });
    const html = await (await t.req(`/c/${p.slug}`)).text();
    expect(html).toContain('name="q_before"');
    const missing = await t.req(`/c/${p.slug}`, { form: good });
    expect(missing.status).toBe(400);
    expect(await missing.text()).toContain("Please answer this one");
    await t.req(`/c/${p.slug}`, { form: { ...good, q_before: "Spreadsheets", q_tip: "" } });
    const [item] = await inbox();
    expect(item!.answers).toEqual([{ question: "What did you use before?", answer: "Spreadsheets" }]);
  });

  it("keeps website and social fields only when they're turned on", async () => {
    const { t, p, inbox } = await setup({ fields: { role: true, company: true, photo: true, website: true, x: true, linkedin: false } });
    await t.req(`/c/${p.slug}`, { form: { ...good, authorWebsite: "https://ann.test", authorX: "@ann", authorLinkedin: "https://www.linkedin.com/in/ann" } });
    const [item] = await inbox();
    expect(item).toMatchObject({ authorWebsite: "https://ann.test", authorX: "ann", authorLinkedin: null });
  });

  it("lets people choose to share without their name, or not at all", async () => {
    const { t, p, inbox } = await setup({ consent: "choice" });
    const none = await t.req(`/c/${p.slug}`, { form: { text: "Nice", authorName: "Ann" } });
    expect(none.status).toBe(400);
    expect(await none.text()).toContain("Please choose one");
    await t.req(`/c/${p.slug}`, { form: { text: "Quietly great", authorName: "Bob", share: "anonymous" } });
    await t.req(`/c/${p.slug}`, { form: { text: "Just for you", authorName: "Cat", share: "private" } });
    const items = await inbox();
    expect(items.find((i) => i.authorName === "Bob")).toMatchObject({ anonymous: true, kind: "testimonial" });
    expect(items.find((i) => i.authorName === "Cat")).toMatchObject({ kind: "feedback" });
  });

  it("auto-approves and tags when set", async () => {
    const { t, p, inbox } = await setup({ autoApprove: true, autoTags: ["launch"] });
    await t.req(`/c/${p.slug}`, { form: good });
    const [item] = await inbox();
    expect(item).toMatchObject({ status: "approved", tags: ["launch"] });
  });

  it("stops taking submissions while paused", async () => {
    const { t, p, inbox } = await setup({ paused: true });
    expect(await (await t.req(`/c/${p.slug}`)).text()).toContain("taking a break");
    expect((await t.req(`/c/${p.slug}`, { form: good })).status).toBe(403);
    expect(await inbox()).toHaveLength(0);
  });

  it("shows the welcome page first when it's on", async () => {
    const { t, p } = await setup({ welcome: { enabled: true, title: "Hi there", message: "Two minutes?" } });
    const html = await (await t.req(`/c/${p.slug}`)).text();
    expect(html.indexOf('data-step="welcome"')).toBeLessThan(html.indexOf('data-step="rating"'));
    expect(html).toContain("<h1 id=\"sw-title\"");
  });
});

describe("several forms per project", () => {
  async function setup() {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const launch = { id: "launch1", name: "Launch day", slug: "launch", heading: "How was launch day?", askRating: false, thankYou: "Thanks, launch crew!" };
    const res = await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { forms: [launch] } }, cookie });
    expect(res.status).toBe(200);
    const inbox = async () => (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as Record<string, unknown>[];
    return { t, p, cookie, inbox };
  }

  it("serve each extra form at its own link with its own settings", async () => {
    const { t, p } = await setup();
    const html = await (await t.req(`/c/${p.slug}/launch`)).text();
    expect(html).toContain("How was launch day?");
    expect(html).toContain(`action="/c/${p.slug}/launch"`);
    expect(html).not.toContain('name="rating"');
    expect((await t.req(`/c/${p.slug}/nope`)).status).toBe(404);
    // The main form is untouched.
    expect(await (await t.req(`/c/${p.slug}`)).text()).toContain('name="rating"');
  });

  it("remember which form a testimonial came from and thank with that form's message", async () => {
    const { t, p, inbox } = await setup();
    const res = await t.req(`/c/${p.slug}/launch`, { form: { text: "Smooth launch", authorName: "Lee", consent: "true" } });
    expect(res.headers.get("location")).toBe(`/c/${p.slug}/thanks?form=launch`);
    expect(await (await t.req(`/c/${p.slug}/thanks?form=launch`)).text()).toContain("Thanks, launch crew!");
    await t.req(`/c/${p.slug}`, { form: { text: "Main form", authorName: "Kim", consent: "true" } });
    const items = await inbox();
    expect(items.find((i) => i.authorName === "Lee")?.formId).toBe("launch1");
    expect(items.find((i) => i.authorName === "Kim")?.formId).toBeNull();
  });

  it("reject reserved or duplicate form links", async () => {
    const { t, p, cookie } = await setup();
    const bad = (forms: unknown[]) => t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { forms } }, cookie });
    expect((await bad([{ id: "a", name: "A", slug: "thanks" }])).status).toBe(400);
    expect((await bad([{ id: "a", name: "A", slug: "x" }, { id: "b", name: "B", slug: "x" }])).status).toBe(400);
  });
});
