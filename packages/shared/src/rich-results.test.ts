import { describe, expect, it } from "vitest";
import { countsForRichResults, jsonForScript, richResultsData } from "./rich-results.ts";
import { richResultsSchema } from "./schemas.ts";

const summary = { count: 14, rated: 12, average: 4.8 };
const settings = (o: Record<string, unknown> = {}) => richResultsSchema.parse(o);

describe("richResultsData", () => {
  it("is off by default and when nothing is rated", () => {
    expect(richResultsData(settings(), "Acme", summary)).toBeNull();
    expect(richResultsData(settings({ type: "product" }), "Acme", { count: 3, rated: 0, average: null })).toBeNull();
  });

  it("describes a product with its average rating", () => {
    expect(richResultsData(settings({ type: "product" }), "Acme Notes", summary)).toEqual({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Acme Notes",
      aggregateRating: { "@type": "AggregateRating", ratingValue: 4.8, ratingCount: 12, bestRating: 5, worstRating: 1 },
    });
  });

  it("describes software with the price Google requires, and a chosen name", () => {
    const data = richResultsData(settings({ type: "software", name: "Acme Notes for Teams", price: 9.5, currency: "eur", category: "DeveloperApplication" }), "Acme", summary);
    expect(data).toMatchObject({
      "@type": "SoftwareApplication",
      name: "Acme Notes for Teams",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: 9.5, priceCurrency: "EUR" },
      aggregateRating: { ratingValue: 4.8, ratingCount: 12 },
    });
  });

  it("rejects bad settings", () => {
    expect(richResultsSchema.safeParse({ type: "organization" }).success).toBe(false);
    expect(richResultsSchema.safeParse({ currency: "dollars" }).success).toBe(false);
    expect(richResultsSchema.safeParse({ price: -1 }).success).toBe(false);
    expect(richResultsSchema.safeParse({ category: "VideoGame" }).success).toBe(false);
  });
});

describe("countsForRichResults", () => {
  it("counts only testimonials left through a form", () => {
    expect(countsForRichResults({ source: "form" })).toBe(true);
    for (const source of ["link", "csv", "extension", "email"]) expect(countsForRichResults({ source })).toBe(false);
  });
});

describe("jsonForScript", () => {
  it("can't close the script tag or open a comment", () => {
    const out = jsonForScript({ name: "</script><script>alert(1)</script><!-- & \u2028" });
    expect(out).not.toMatch(/[<>&\u2028]/);
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script><!-- & \u2028" });
  });
});
