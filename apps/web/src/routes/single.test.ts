import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

type Item = { id: string; authorName: string; status: string };

/** A project with testimonials sent through the form and approved by hand, so the anonymous one stays anonymous. */
async function setup() {
  const t = makeTestApp();
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  // "choice" lets people share without their name; the company field is off by default.
  await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { consent: "choice", fields: { company: true } } } }, cookie });
  await t.req(`/c/${p.slug}`, { form: { authorName: "Ana Lee", authorCompany: "Brightly", text: "Signups went up the week we added it.", rating: "5", share: "public" } });
  await t.req(`/c/${p.slug}`, { form: { authorName: "Kim Secret", authorCompany: "Hidden Co", text: "Quick to set up.", rating: "4", share: "anonymous" } });
  await t.req(`/c/${p.slug}`, { form: { authorName: "Not Yet", text: "Still waiting for approval.", share: "public" } });
  const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as Item[];
  const by = (name: string) => inbox.find((i) => i.authorName === name)!;
  for (const name of ["Ana Lee", "Kim Secret"]) {
    await t.req(`/api/testimonials/${by(name).id}`, { method: "PATCH", json: { status: "approved" }, cookie });
  }
  return { t, p, cookie, ana: by("Ana Lee"), kim: by("Kim Secret"), pending: by("Not Yet") };
}

describe("single-testimonial pages", () => {
  it("show one approved testimonial with links back to the wall and the form", async () => {
    const { t, p, ana } = await setup();
    const res = await t.req(`/w/${p.slug}/t/${ana.id}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<title>Ana Lee on Acme</title>");
    expect(html).toContain("Signups went up the week we added it.");
    expect(html).toContain('data-layout="single"');
    expect(html).toContain(`<link rel="canonical" href="http://localhost:3000/w/${p.slug}/t/${ana.id}"/>`);
    expect(html).toContain(`href="/w/${p.slug}"`);
    expect(html).toContain(`href="/c/${p.slug}"`);
    // Only that one.
    expect(html).not.toContain("Quick to set up.");
  });

  it("keep anonymous testimonials anonymous, title included", async () => {
    const { t, p, kim } = await setup();
    const html = await (await t.req(`/w/${p.slug}/t/${kim.id}`)).text();
    expect(html).toContain("Quick to set up.");
    expect(html).toContain("<title>Verified customer on Acme</title>");
    expect(html).not.toContain("Kim Secret");
    expect(html).not.toContain("Hidden Co");
  });

  it("are not found for unapproved, hidden, unknown or other projects' testimonials", async () => {
    const { t, p, cookie, ana, pending } = await setup();
    expect((await t.req(`/w/${p.slug}/t/${pending.id}`)).status).toBe(404);
    expect((await t.req(`/w/${p.slug}/t/00000000-0000-4000-8000-000000000000`)).status).toBe(404);
    expect((await t.req(`/w/${p.slug}/t/bad%20id`)).status).toBe(404);
    const other = await t.createProject(cookie);
    expect((await t.req(`/w/${other.slug}/t/${ana.id}`)).status).toBe(404);
    await t.req(`/api/testimonials/${ana.id}`, { method: "PATCH", json: { status: "hidden" }, cookie });
    expect((await t.req(`/w/${p.slug}/t/${ana.id}`)).status).toBe(404);
    expect((await t.req(`/w/${p.slug}/t/${ana.id}/embed`)).status).toBe(404);
  });

  it("embed in an iframe without the page around it", async () => {
    const { t, p, ana } = await setup();
    const html = await (await t.req(`/w/${p.slug}/t/${ana.id}/embed`)).text();
    expect(html).toContain("Signups went up the week we added it.");
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).not.toContain("See all testimonials");
  });

  it("come through the public API for the embed script, with the fonts", async () => {
    const { t, p, kim, pending } = await setup();
    const res = await t.req(`/api/public/walls/${p.slug}?testimonial=${kim.id}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { layout: string; fonts: string; url: string; testimonials: { authorName: string; authorCompany: string | null }[] };
    expect(body.layout).toBe("single");
    expect(body.url).toBe(`http://localhost:3000/w/${p.slug}/t/${kim.id}`);
    expect(body.fonts).toContain("Laurels Serif");
    expect(body.testimonials).toEqual([expect.objectContaining({ authorName: "Verified customer", authorCompany: null })]);
    expect((await t.req(`/api/public/walls/${p.slug}?testimonial=${pending.id}`)).status).toBe(404);
  });
});
