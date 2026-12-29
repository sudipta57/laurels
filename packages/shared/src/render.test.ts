import { describe, expect, it } from "vitest";
import { WALL_CSS, highlightText, ratingSummary, renderWall, shortName, shortQuote, sortForWall } from "./render.ts";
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

  it("draws star ratings with the star icon, faint for the stars not given", () => {
    const html = renderWall([{ ...base, rating: 3 }], settings, { badge: false }).html;
    expect(html).toContain('<div class="lw-stars" role="img" aria-label="3 out of 5 stars">');
    expect(html.match(/class="lw-star"/g)).toHaveLength(3);
    expect(html.match(/class="lw-star lw-star-off"/g)).toHaveLength(2);
    expect(html).not.toContain("★");
    expect(WALL_CSS).toMatch(/\.lw-star\{[^}]*mask:url\("data:image\/svg\+xml,/);
  });

  it("shows a source icon named after the site, unless turned off", () => {
    const item = { ...base, sourceUrl: "https://x.com/someone/status/1" };
    const html = renderWall([item], settings, { badge: false }).html;
    expect(html).toContain('aria-label="View on X"');
    expect(html).toMatch(/<div class="lw-card-top"><div class="lw-stars"[^]*<a class="lw-source"[^]*<\/svg><\/a><\/div>/);
    expect(renderWall([{ ...item, sourceUrl: "https://www.g2.com/x" }], settings, { badge: false }).html).toContain('<span aria-hidden="true">G2</span></a>');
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

describe("templates", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...base, id: String(i), authorName: `Person ${i}`, text: `Quote number ${i}` }));
  const render = (layout: string, items: PublicTestimonial[], extra: Record<string, unknown> = {}) =>
    renderWall(items, wallSettingsSchema.parse({ layout, ...extra }), { badge: false }).html;

  it("marquee: pills of short quotes, repeated for a seamless loop but read once", () => {
    const html = render("marquee", [{ ...base, text: "Long story. It saved us hours every week.", highlights: ["saved us hours"] }]);
    expect(html).toContain('<span class="lw-pill-text">“saved us hours”</span>');
    expect(html).toContain('<ul class="lw-row" aria-hidden="true">');
    // Only the first copy is read out; the repeats are hidden from screen readers.
    expect(html.match(/<li class="lw-pill">/g)).toHaveLength(1);
    expect(html).toContain('<span class="lw-sr"> (Priya)</span>');
  });

  it("marquee: two strips going opposite ways once there are eight or more", () => {
    expect(render("marquee", many(7)).match(/class="lw-track/g)).toHaveLength(1);
    const two = render("marquee", many(8));
    expect(two.match(/class="lw-track/g)).toHaveLength(2);
    expect(two).toContain("lw-track lw-reverse");
  });

  it("hero: one big quote with the highlight, the name and 'role, company'", () => {
    const html = render("hero", [
      { ...base, text: "We moved in an afternoon and our signups went up.", highlights: ["signups went up"], authorRole: "CTO", authorCompany: "Brightly" },
      { ...base, id: "2", text: "Second" },
    ]);
    expect(html).toContain('<blockquote class="lw-hero-text">“We moved in an afternoon and our <mark class="lw-hl">signups went up</mark>.”</blockquote>');
    expect(html).toContain("<b>Priya</b> · CTO, Brightly");
    expect(html).not.toContain("Second");
  });

  it("hero: a long testimonial shows the sentence with the highlight", () => {
    const text = `${"Lots of setup detail here. ".repeat(12)}It paid for itself in a week. ${"More words. ".repeat(10)}`;
    const html = render("hero", [{ ...base, text, highlights: ["paid for itself"] }]);
    expect(html).toContain("“It <mark class=\"lw-hl\">paid for itself</mark> in a week.”");
    expect(render("hero", [{ ...base, text }])).toMatch(/“Lots of setup[^”]*…”/);
  });

  it("pull quotes: the highlighted phrase or a short start, with who said it", () => {
    const html = render("quotes", [{ ...base, text: "Long intro. Best tool we bought this year.", highlights: ["Best tool we bought this year"] }, { ...base, id: "2", authorName: "Kim", text: "x ".repeat(200) }]);
    expect(html).toContain('<blockquote class="lw-pq-text">“Best tool we bought this year”</blockquote>');
    expect(html).toMatch(/<blockquote class="lw-pq-text">“(x ){20,}x…”<\/blockquote>/);
    expect(html).toContain('<span class="lw-name">Kim</span>');
  });

  it("list: the same cards, stacked", () => {
    const html = render("list", many(3));
    expect(html.match(/class="lw-card"/g)).toHaveLength(3);
    expect(WALL_CSS).toContain('.lw-wall[data-layout="list"] .lw-items{display:flex;flex-direction:column');
  });

  it("rating badge: exact average, stars filled to match, count, and a link to the wall", () => {
    const items = [{ ...base, rating: 5 }, { ...base, id: "2", rating: 4 }, { ...base, id: "3", rating: 5 }];
    const html = renderWall(items, wallSettingsSchema.parse({ layout: "badge" }), { badge: false, wallUrl: "https://laurels.codewithsudipta.com/w/acme" }).html;
    expect(html).toContain('<a class="lw-rating" href="https://laurels.codewithsudipta.com/w/acme"');
    expect(html).toContain('<b class="lw-rating-num">4.7</b>');
    expect(html).toContain('aria-label="4.7 out of 5 stars"');
    expect(html).toContain('style="width:94%"');
    expect(html).toContain("from 3 testimonials");
    expect(render("badge", items, { caption: "from {count} happy teams" })).toContain("from 3 happy teams");
    // Without ratings it still counts, and without a wall link it's a plain box.
    const unrated = render("badge", [{ ...base, rating: null }]);
    expect(unrated).toContain('<div class="lw-rating"><b class="lw-rating-num">1</b><span class="lw-rating-n">testimonial</span>');
  });

  it("avatar strip: photos first, four faces and +N past five, caption and stars", () => {
    const people = many(9).map((t, i) => (i === 7 ? { ...t, authorAvatarUrl: "https://cdn.example.com/7.jpg" } : t));
    const html = render("avatars", people, { caption: "Loved by makers" });
    expect(html.match(/<span class="lw-avatar lw-t\d"/g)).toHaveLength(4);
    expect(html).toMatch(/<span class="lw-faces"><span class="lw-avatar lw-t\d" aria-hidden="true"><span class="lw-initials">P7<\/span><img src="https:\/\/cdn.example.com\/7.jpg"/);
    expect(html).toContain('<span class="lw-avatar lw-more" aria-hidden="true">+5</span>');
    expect(html).toContain("<b>Loved by makers</b>");
    expect(html).toContain('aria-label="5.0 out of 5 stars"');
    // Five or fewer: everyone, no bubble.
    expect(render("avatars", many(5))).not.toContain("lw-more");
  });

  it("company logos: each company once, as wordmarks, never for anonymous testimonials", () => {
    const html = render("logos", [
      { ...base, authorCompany: "Brightly" },
      { ...base, id: "2", authorCompany: "brightly" },
      { ...base, id: "3", authorCompany: "Kumo & Co" },
      { ...base, id: "4", authorCompany: null },
    ]);
    expect(html.match(/<li class="lw-logo">/g)).toHaveLength(2);
    expect(html).toContain('<li class="lw-logo">Kumo &amp; Co</li>');
    expect(html).toContain("Trusted by people at");
    expect(render("logos", [base])).toContain('<p class="lw-empty">');
  });

  it("toast: a plain stack on pages, short names and quotes", () => {
    const html = render("toast", [{ ...base, authorName: "Marco Rossi", text: "Set up our wall in five minutes." }]);
    expect(html).toContain("<b>Marco R.</b>");
    expect(html).toContain('<blockquote class="lw-toast-text">“Set up our wall in five minutes.”</blockquote>');
    expect(html).not.toContain("data-float");
    expect(html).not.toContain("data-lw-close");
  });

  it("toast: floats and takes turns inside the widget, with a close button", () => {
    const settingsToast = wallSettingsSchema.parse({ layout: "toast" });
    const html = renderWall(many(3), settingsToast, { badge: false, float: true }).html;
    expect(html).toContain('class="lw-wall" data-layout="toast" data-theme="light" data-float');
    expect(html).toContain("@keyframes lw-toast-3{");
    expect(html).toContain("animation:lw-toast-3 21s linear calc(2s + var(--lw-i) * 7s) infinite both");
    expect(html).toMatch(/<button type="button" class="lw-toast-close" data-lw-close aria-label="Close testimonials"><svg [^>]*aria-hidden="true"[^>]*><path d="M18 6 6 18"\/>/);
    // Nothing to show: no empty popup.
    expect(renderWall([], settingsToast, { badge: true, float: true }).html).toBe("");
    // Other templates never float.
    expect(renderWall(many(2), wallSettingsSchema.parse({ layout: "grid" }), { badge: false, float: true }).html).not.toContain("data-float");
  });

  it("label every testimonial given for a reward, in every template that shows one", () => {
    const rewarded = [{ ...base, rewarded: true, authorCompany: "Brightly" }, { ...base, id: "2", authorName: "Kim" }];
    for (const layout of ["grid", "carousel", "list", "single", "quotes", "hero"]) {
      expect(render(layout, rewarded), layout).toContain("Got a thank-you reward");
      expect(render(layout, [rewarded[1]!]), layout).not.toContain("reward");
    }
    // Small spaces use the short label, outside the quote so it's never cut off.
    expect(render("marquee", rewarded)).toContain('</span><span class="lw-pill-tag">Got a reward</span>');
    expect(render("toast", rewarded)).toContain('<p class="lw-reward">Got a reward</p>');
    // Summaries say their numbers include rewarded testimonials.
    expect(render("badge", rewarded)).toContain("Some reviewers got a thank-you reward.");
    expect(render("avatars", rewarded)).toContain("Some reviewers got a thank-you reward.");
    expect(render("badge", [rewarded[1]!])).not.toContain("reward");
  });

  it("never puts 'inherit' inside a list of fonts (browsers drop the whole rule)", () => {
    expect(WALL_CSS).not.toMatch(/font-family:[^;}]*"[^;}]*inherit/);
  });

  it("stops every animation for people who prefer less motion", () => {
    expect(WALL_CSS).toMatch(/@media \(prefers-reduced-motion:reduce\)\{[^@]*\.lw-track\{animation:none\}/);
  });
});

describe("shortName", () => {
  it("keeps the first name and the last initial", () => {
    expect(shortName("Marco Rossi")).toBe("Marco R.");
    expect(shortName("Ana María de la luz")).toBe("Ana L.");
    expect(shortName("Cher")).toBe("Cher");
    expect(shortName("Verified customer")).toBe("Verified customer");
  });
});

describe("shortQuote", () => {
  it("prefers a highlighted phrase, then cuts long text at a word", () => {
    expect(shortQuote({ text: "a b c", highlights: ["b"] }, 50)).toBe("b");
    expect(shortQuote({ text: "a b c", highlights: ["b"] }, 50, false)).toBe("a b c");
    expect(shortQuote({ text: "Set up our wall in five minutes, honestly.", highlights: [] }, 30)).toBe("Set up our wall in five…");
    expect(shortQuote({ text: "Short\n\nand sweet" }, 30)).toBe("Short and sweet");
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
