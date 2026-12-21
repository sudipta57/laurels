import { describe, expect, it } from "vitest";
import { ratingSummary, renderWall, sortForWall } from "./render.ts";
import { wallSettingsSchema, type PublicTestimonial } from "./schemas.ts";

const base: PublicTestimonial = {
  id: "1",
  authorName: "Priya",
  authorRole: null,
  authorCompany: null,
  authorAvatarUrl: null,
  text: "Great",
  rating: 5,
  videoUrl: null,
  sourceUrl: null,
  favourite: false,
  createdAt: "2026-01-01T00:00:00.000Z",
};
const settings = wallSettingsSchema.parse({});

describe("renderWall", () => {
  it("escapes user content", () => {
    const { html } = renderWall(
      [{ ...base, authorName: `<img src=x onerror=alert(1)>`, text: `"><script>alert(1)</script>` }],
      settings,
      { badge: false },
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
  });

  it("only uses https avatar and source links", () => {
    const { html } = renderWall(
      [{ ...base, authorAvatarUrl: "javascript:alert(1)", sourceUrl: "http://insecure.example" }],
      settings,
      { badge: false },
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("insecure.example");
  });

  it("plays uploaded video files and shows storage photos", () => {
    const { html } = renderWall(
      [{ ...base, videoUrl: "https://media.example.com/p/video/a.webm", authorAvatarUrl: "https://media.example.com/p/photo/a.jpg" }],
      settings,
      { badge: false },
    );
    expect(html).toContain('<video src="https://media.example.com/p/video/a.webm"');
    expect(html).toContain('<img class="lw-avatar" src="https://media.example.com/p/photo/a.jpg"');
  });

  it("shows the badge only when asked", () => {
    expect(renderWall([base], settings, { badge: true }).html).toContain("Made with");
    expect(renderWall([base], settings, { badge: false }).html).not.toContain("Made with");
  });

  it("single layout shows one card, favourites first", () => {
    const items = [base, { ...base, id: "2", text: "Favourite one", favourite: true }];
    const { html } = renderWall(items, { ...settings, layout: "single" }, { badge: false });
    expect(html).toContain("Favourite one");
    expect(html.match(/class="lw-card"/g)).toHaveLength(1);
  });

  it("ignores an unsafe accent colour", () => {
    const { html } = renderWall([base], { ...settings, accent: "red;}body{display:none" }, { badge: false });
    expect(html).toContain("--lw-accent:#1D2B4F");
  });
});

describe("sortForWall", () => {
  it("puts favourites first, then newest", () => {
    const sorted = sortForWall([
      { ...base, id: "old", createdAt: "2026-01-01T00:00:00.000Z" },
      { ...base, id: "new", createdAt: "2026-03-01T00:00:00.000Z" },
      { ...base, id: "fav", createdAt: "2025-01-01T00:00:00.000Z", favourite: true },
    ]);
    expect(sorted.map((t) => t.id)).toEqual(["fav", "new", "old"]);
  });
});

describe("ratingSummary", () => {
  it("averages only the rated testimonials", () => {
    const s = ratingSummary([{ ...base, rating: 5 }, { ...base, rating: 4 }, { ...base, rating: null }]);
    expect(s).toEqual({ count: 3, rated: 2, average: 4.5 });
  });
  it("has no average when nothing is rated", () => {
    expect(ratingSummary([{ ...base, rating: null }])).toEqual({ count: 1, rated: 0, average: null });
    expect(ratingSummary([])).toEqual({ count: 0, rated: 0, average: null });
  });
});
