import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

async function setup() {
  const t = makeTestApp();
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const patch = (settings: unknown) => t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings }, cookie });
  const page = async () => (await t.req(`/w/${p.slug}`)).text();
  const jsonLd = async () => {
    const m = (await page()).match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
    return m ? (JSON.parse(m[1]!) as Record<string, any>) : null;
  };

  // Through the form: a 5 and a 4 as testimonials, a 2 as private feedback.
  await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Great tool", rating: "5", consent: "true" } });
  await t.req(`/c/${p.slug}`, { form: { authorName: "Kim", text: "Pretty good", rating: "4", consent: "true" } });
  await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "2", feedback: "The export was confusing" } });
  // Imported from elsewhere: never counts.
  await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: [{ authorName: "Lee", text: "Meh", rating: 1 }] }, cookie });
  // Approve Ana only; Kim stays pending.
  const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string; authorName: string }[];
  const ana = inbox.find((i) => i.authorName === "Ana")!;
  await t.req(`/api/testimonials/${ana.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
  return { t, p, patch, page, jsonLd, inbox };
}

describe("star ratings in Google (JSON-LD)", () => {
  it("are off until the owner says what the testimonials are about", async () => {
    const { page, jsonLd } = await setup();
    expect(await jsonLd()).toBeNull();
    // The wall's own summary: Ana (5) and the import (1).
    expect(await page()).toContain("from 2 testimonials");
  });

  it("count every rating left through the forms, private feedback too, and no imports", async () => {
    const { patch, page, jsonLd, inbox } = await setup();
    expect(inbox.some((i) => i.authorName === "Anonymous")).toBe(true); // the private feedback
    expect((await patch({ richResults: { type: "product" } })).status).toBe(200);
    expect(await jsonLd()).toEqual({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Acme",
      aggregateRating: { "@type": "AggregateRating", ratingValue: 3.7, ratingCount: 3, bestRating: 5, worstRating: 1 },
    });
    // People see the same rating Google gets.
    const html = await page();
    expect(html).toContain("<b>3.7</b>");
    expect(html).toContain("from 3 ratings");
  });

  it("describe software with its price, and keep a strange name inside the script tag", async () => {
    const { patch, page, jsonLd } = await setup();
    await patch({ richResults: { type: "software", name: "</script><script>alert(1)</script>", price: 12, currency: "usd" } });
    expect(await page()).not.toContain("<script>alert(1)");
    expect(await jsonLd()).toMatchObject({
      "@type": "SoftwareApplication",
      name: "</script><script>alert(1)</script>",
      offers: { "@type": "Offer", price: 12, priceCurrency: "USD" },
      operatingSystem: "Web",
    });
  });

  it("stay out of embeds and the widget API", async () => {
    const { t, p, patch } = await setup();
    await patch({ richResults: { type: "product" } });
    expect(await (await t.req(`/w/${p.slug}/embed`)).text()).not.toContain("application/ld+json");
  });

  it("reject settings Google wouldn't accept", async () => {
    const { patch } = await setup();
    expect((await patch({ richResults: { type: "organization" } })).status).toBe(400);
    expect((await patch({ richResults: { currency: "dollars" } })).status).toBe(400);
  });
});
