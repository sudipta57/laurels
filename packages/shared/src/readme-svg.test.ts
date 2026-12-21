import { describe, expect, it } from "vitest";
import { renderReadmeSvg, wrapText } from "./readme-svg.ts";
import type { PublicTestimonial } from "./schemas.ts";

const t = (over: Partial<PublicTestimonial> = {}): PublicTestimonial => ({
  id: "1", authorName: "Ana", authorRole: "CTO", authorCompany: null, authorAvatarUrl: null,
  text: "Great", rating: 5, videoUrl: null, sourceUrl: null, favourite: false, createdAt: "2026-01-01T00:00:00Z", ...over,
});

describe("wrapText", () => {
  it("wraps by words and trims overflow with an ellipsis", () => {
    expect(wrapText("one two three four", 9, 5)).toEqual(["one two", "three", "four"]);
    expect(wrapText("aaa bbb ccc ddd", 3, 2)).toEqual(["aaa", "bb…"]);
  });
});

describe("renderReadmeSvg", () => {
  it("escapes text and limits the count", () => {
    const svg = renderReadmeSvg(
      [t({ text: "<script>x</script> & more" }), t({ id: "2" }), t({ id: "3" })],
      { count: 2, accent: "#123456", badge: true, name: "Acme" },
    );
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toContain("<script>");
    expect(svg.match(/class="card"/g)).toHaveLength(2);
    expect(svg).toContain("Made with Laurels");
    expect(svg).toMatch(/^<svg xmlns/);
  });
});

describe("rewarded testimonials in the README image", () => {
  it("say so next to the name", () => {
    expect(renderReadmeSvg([t({ rewarded: true })], { count: 1, accent: "#1D2B4F", badge: false, name: "Acme" })).toContain("Ana · CTO · Got a thank-you reward");
  });
});
