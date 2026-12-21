import { describe, expect, it } from "vitest";
import { reviewSiteFor } from "./review-sites.ts";

describe("reviewSiteFor", () => {
  it("knows the review sites and their rules", () => {
    expect(reviewSiteFor("https://www.g2.com/products/acme/reviews/x")?.name).toBe("G2");
    expect(reviewSiteFor("https://www.capterra.co.uk/reviews/123/acme")?.name).toBe("Capterra");
    expect(reviewSiteFor("https://www.getapp.com/x")?.name).toBe("Capterra");
    expect(reviewSiteFor("https://uk.trustpilot.com/review/acme.com")?.rule).toMatch(/paid Trustpilot plan/);
    expect(reviewSiteFor("https://maps.google.com/?cid=1")?.name).toBe("Google");
    expect(reviewSiteFor("https://www.producthunt.com/products/acme")?.name).toBe("Product Hunt");
  });

  it("points to the better route for your own apps", () => {
    expect(reviewSiteFor("https://apps.apple.com/us/app/notes/id123")?.instead).toBe("appstore");
    expect(reviewSiteFor("https://play.google.com/store/apps/details?id=com.acme")?.instead).toBe("googleplay");
  });

  it("returns null for other links and non-links", () => {
    expect(reviewSiteFor("https://example.com/post")).toBeNull();
    expect(reviewSiteFor("not a link")).toBeNull();
  });
});
