import { describe, expect, it } from "vitest";
import { highlightText, ratingSummary, renderWall, sortForWall } from "./render.ts";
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
    expect(html).toContain('<img src="https://media.example.com/p/photo/a.jpg"');
  });

  it("shows the badge only when asked", () => {
    expect(renderWall([base], settings, { badge: true }).html).toContain("Made with");
    expect(renderWall([base], settings, { badge: false }).html).not.toContain("Made with");
  });

  it("single layout shows only the first card", () => {
    const items = [{ ...base, text: "First one" }, { ...base, id: "2", text: "Second one" }];
    const { html } = renderWall(items, { ...settings, layout: "single" }, { badge: false });
    expect(html).toContain("First one");
    expect(html).not.toContain("Second one");
  });

  it("keeps initials under the photo, so a missing or blank photo still shows something", () => {
    const withPhoto = renderWall([{ ...base, authorName: "Priya Shah", authorAvatarUrl: "https://cdn.example.com/p.jpg" }], settings, { badge: false }).html;
    expect(withPhoto).toMatch(/<span class="lw-initials">PS<\/span><img src="https:\/\/cdn.example.com\/p.jpg"/);
    const gravatar = renderWall([{ ...base, gravatarUrl: "https://gravatar.com/avatar/abc?d=blank" }], settings, { badge: false }).html;
    expect(gravatar).toContain('<img src="https://gravatar.com/avatar/abc?d=blank"');
    const none = renderWall([base], settings, { badge: false }).html;
    expect(none).toContain('<span class="lw-initials">P</span></span>');
  });

  it("shows a source icon named after the site, unless turned off", () => {
    const item = { ...base, sourceUrl: "https://x.com/someone/status/1" };
    const html = renderWall([item], settings, { badge: false }).html;
    expect(html).toContain('aria-label="View on X"');
    expect(html).toMatch(/<div class="lw-card-top"><div class="lw-stars"[^]*<a class="lw-source"[^]*<span aria-hidden="true">X<\/span><\/a><\/div>/);
    // Unknown sites get a plain arrow without a name.
    expect(renderWall([{ ...item, sourceUrl: "https://blog.acme.test/p" }], settings, { badge: false }).html).toContain('aria-label="View on blog.acme.test"');
    expect(renderWall([item], { ...settings, showSource: false }, { badge: false }).html).not.toContain("x.com");
  });

  it("marks highlighted phrases, unless turned off", () => {
    const item = { ...base, text: "It saved us <hours> every week.", highlights: ["saved us <hours>"] };
    expect(renderWall([item], settings, { badge: false }).html).toContain('It <mark class="lw-hl">saved us &lt;hours&gt;</mark> every week.');
    expect(renderWall([item], { ...settings, showHighlights: false }, { badge: false }).html).not.toContain("<mark");
  });

  it("ignores an unsafe accent colour", () => {
    const { html } = renderWall([base], { ...settings, accent: "red;}body{display:none" }, { badge: false });
    expect(html).toContain("--lw-accent:#1D2B4F");
  });
});

describe("highlightText", () => {
  it("escapes everything and skips phrases that are missing, empty or overlapping", () => {
    expect(highlightText("a & b & c", ["b", "zzz", " ", "& b &"])).toBe('a &amp; <mark class="lw-hl">b</mark> &amp; c');
    expect(highlightText("one two three", ["three", "one"])).toBe('<mark class="lw-hl">one</mark> two <mark class="lw-hl">three</mark>');
    expect(highlightText("<b>", undefined)).toBe("&lt;b&gt;");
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
