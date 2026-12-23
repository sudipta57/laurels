import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { gravatarFor } from "../data.ts";
import { makeTestApp } from "../test/harness.ts";

type Settings = { wall: Record<string, unknown>; widgets: Record<string, unknown>[] };

async function setup() {
  const t = makeTestApp();
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const patch = (settings: unknown) => t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings }, cookie });
  return { t, p, cookie, patch };
}

describe("widgets", () => {
  it("are saved with the project and kept when other settings change", async () => {
    const { patch } = await setup();
    const res = await patch({ widgets: [{ id: "hero1", name: "Hero badge", layout: "badge" }] });
    expect(res.status).toBe(200);
    const after = (await (await patch({ wall: { theme: "dark" } })).json()) as { settings: Settings };
    expect(after.settings.wall.theme).toBe("dark");
    expect(after.settings.widgets).toHaveLength(1);
    expect(after.settings.widgets[0]).toMatchObject({ id: "hero1", layout: "badge", pick: "auto" });
  });

  it("reject bad widgets", async () => {
    const { patch } = await setup();
    expect((await patch({ widgets: [{ id: "a", name: "A", layout: "spiral" }] })).status).toBe(400);
    expect((await patch({ widgets: [{ id: "a", name: "A" }, { id: "a", name: "B" }] })).status).toBe(400);
  });
});

describe("serving widgets", () => {
  async function withTestimonials() {
    const ctx = await setup();
    const rows = [
      { authorName: "Ana Lee", text: "Signups went up.", rating: 5, authorCompany: "Brightly" },
      { authorName: "Kim Park", text: "Quick to set up.", rating: 4, authorCompany: "Kumo" },
    ];
    const res = await ctx.t.req(`/api/projects/${ctx.p.id}/import/rows`, { json: { rows }, cookie: ctx.cookie });
    expect(res.status).toBeLessThan(300);
    const inbox = (await (await ctx.t.req(`/api/projects/${ctx.p.id}/testimonials`, { cookie: ctx.cookie })).json()) as { id: string; authorName: string }[];
    const ana = inbox.find((i) => i.authorName === "Ana Lee")!;
    await ctx.t.req(`/api/testimonials/${ana.id}`, { method: "PATCH", json: { tags: ["launch"] }, cookie: ctx.cookie });
    return ctx;
  }
  type Wall = { html: string; layout: string; fonts: string; widget: string | null; testimonials: { authorName: string }[] };
  const get = async (t: Awaited<ReturnType<typeof setup>>["t"], url: string) => {
    const res = await t.req(url);
    return { status: res.status, body: res.status === 200 ? ((await res.json()) as Wall) : null };
  };

  it("serve each widget with its own template and picks, and leave the wall alone", async () => {
    const { t, p, patch } = await withTestimonials();
    await patch({ widgets: [{ id: "hero1", name: "Hero", layout: "hero", tags: ["launch"] }, { id: "pop", name: "Popup", layout: "toast" }] });
    const hero = await get(t, `/api/public/walls/${p.slug}?widget=hero1`);
    expect(hero.body).toMatchObject({ widget: "hero1", layout: "hero" });
    expect(hero.body!.testimonials.map((x) => x.authorName)).toEqual(["Ana Lee"]);
    expect(hero.body!.html).toContain("lw-hero-text");
    // Hero uses the Laurels fonts; the plain wall doesn't need them.
    expect(hero.body!.fonts).toContain('font-family:"Laurels Serif"');
    const wall = await get(t, `/api/public/walls/${p.slug}`);
    expect(wall.body).toMatchObject({ widget: null, layout: "grid", fonts: "" });
    expect(wall.body!.testimonials).toHaveLength(2);
  });

  it("float the toast only when the embed script asks", async () => {
    const { t, p, patch } = await withTestimonials();
    await patch({ widgets: [{ id: "pop", name: "Popup", layout: "toast" }] });
    expect((await get(t, `/api/public/walls/${p.slug}?widget=pop&float=1`)).body!.html).toContain("data-float");
    expect((await get(t, `/api/public/walls/${p.slug}?widget=pop`)).body!.html).not.toContain("data-float");
    const iframe = await (await t.req(`/w/${p.slug}/embed?widget=pop`)).text();
    expect(iframe).toContain('data-layout="toast" data-theme="light" style=');
  });

  it("link the rating badge to the wall page", async () => {
    const { t, p, patch } = await withTestimonials();
    await patch({ widgets: [{ id: "b", name: "Badge", layout: "badge" }] });
    const html = (await get(t, `/api/public/walls/${p.slug}?widget=b`)).body!.html;
    expect(html).toContain(`<a class="lw-rating" href="http://localhost:3000/w/${p.slug}"`);
    expect(html).toContain('<b class="lw-rating-num">4.5</b>');
  });

  it("answer 404 for unknown or malformed widgets", async () => {
    const { t, p } = await withTestimonials();
    expect((await t.req(`/api/public/walls/${p.slug}?widget=nope`)).status).toBe(404);
    expect((await t.req(`/api/public/walls/${p.slug}?widget=${"x".repeat(40)}`)).status).toBe(404);
    expect((await t.req(`/w/${p.slug}/embed?widget=nope`)).status).toBe(404);
  });

  it("export every approved testimonial, whatever the wall picks", async () => {
    const { t, p, cookie, patch } = await withTestimonials();
    await patch({ wall: { tags: ["launch"] } });
    expect((await get(t, `/api/public/walls/${p.slug}`)).body!.testimonials).toHaveLength(1);
    const exported = (await (await t.req(`/api/projects/${p.id}/export?format=json`, { cookie })).json()) as { testimonials: unknown[] };
    expect(exported.testimonials).toHaveLength(2);
  });
});

describe("highlights and photos", () => {
  async function one(extra: Record<string, unknown> = {}) {
    const ctx = await setup();
    const row = { authorName: "Ana Lee", authorEmail: " Ana@Example.test ", text: "Our signups went up the week after.", ...extra };
    await ctx.t.req(`/api/projects/${ctx.p.id}/import/rows`, { json: { rows: [row] }, cookie: ctx.cookie });
    const [item] = (await (await ctx.t.req(`/api/projects/${ctx.p.id}/testimonials`, { cookie: ctx.cookie })).json()) as { id: string }[];
    const mark = (highlights: string[]) => ctx.t.req(`/api/testimonials/${item!.id}`, { method: "PATCH", json: { highlights }, cookie: ctx.cookie });
    const wallHtml = async () => ((await (await ctx.t.req(`/api/public/walls/${ctx.p.slug}`)).json()) as { html: string }).html;
    return { ...ctx, mark, wallHtml };
  }

  it("only take highlights that are words from the testimonial, and show them on the wall", async () => {
    const { mark, wallHtml } = await one();
    expect((await mark(["not in the text"])).status).toBe(400);
    expect((await mark(["  "])).status).toBe(400);
    const res = await mark(["signups went up", "signups went up"]);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { highlights: string[] }).highlights).toEqual(["signups went up"]);
    expect(await wallHtml()).toContain('Our <mark class="lw-hl">signups went up</mark> the week after.');
  });

  it("use Gravatar only when the wall turns it on, through the server so the email's hash stays out of the page", async () => {
    const { t, cookie, p, patch, wallHtml } = await one();
    const [item] = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string }[];
    expect(await wallHtml()).not.toContain("/avatar/");
    expect((await t.req(`/avatar/${item!.id}`)).status).toBe(404);
    await patch({ wall: { gravatar: true } });
    const hash = createHash("sha256").update("ana@example.test").digest("hex");
    const html = await wallHtml();
    expect(html).toContain(`<img src="http://localhost:3000/avatar/${item!.id}"`);
    expect(html).not.toContain(hash);
  });

  it("never look up Gravatar for anonymous testimonials or people with a photo", async () => {
    const t = { authorEmail: "a@b.test", authorAvatarUrl: null, anonymous: false };
    expect(await gravatarFor(t)).toMatch(/^https:\/\/gravatar\.com\/avatar\/[0-9a-f]{64}\?s=96&d=blank$/);
    expect(await gravatarFor({ ...t, anonymous: true })).toBeNull();
    expect(await gravatarFor({ ...t, authorAvatarUrl: "https://cdn.test/a.jpg" })).toBeNull();
    expect(await gravatarFor({ ...t, authorEmail: null })).toBeNull();
  });

  it("pass the Gravatar picture on, and nothing that isn't an image", async () => {
    const asked: string[] = [];
    let reply = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
    const gravatarFetch = (async (input: RequestInfo | URL) => (asked.push(String(input)), reply())) as typeof fetch;
    const t = makeTestApp({}, { gravatarFetch });
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: [{ authorName: "Ana", authorEmail: "ana@example.test", text: "Great." }] }, cookie });
    const [item] = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string; status: string }[];
    await t.req(`/api/testimonials/${item!.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { wall: { gravatar: true } } }, cookie });
    const res = await t.req(`/avatar/${item!.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(asked[0]).toMatch(/^https:\/\/gravatar\.com\/avatar\/[0-9a-f]{64}\?s=96&d=blank$/);
    reply = () => new Response("<html>", { headers: { "content-type": "text/html" } });
    expect((await t.req(`/avatar/${item!.id}`)).status).toBe(404);
  });
});
