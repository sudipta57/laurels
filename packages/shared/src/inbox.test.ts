import { describe, expect, it } from "vitest";
import { bulkActionSchema, inboxFilterSchema, matchesInboxFilter, tagsInUse, type FilterableTestimonial } from "./inbox.ts";

const base: FilterableTestimonial = {
  status: "pending",
  kind: "testimonial",
  rating: 5,
  source: "form",
  tags: ["Pricing", "onboarding"],
  formId: null,
  videoUrl: null,
  text: "Setup took five minutes.",
  authorName: "Ada Lovelace",
  authorRole: "CTO",
  authorCompany: "Engines Ltd",
  authorEmail: "ada@engines.test",
};
const t = (over: Partial<FilterableTestimonial>) => ({ ...base, ...over });

describe("matchesInboxFilter", () => {
  it("matches everything with no filter", () => {
    expect(matchesInboxFilter(base, {})).toBe(true);
  });

  it("filters by status and kind", () => {
    expect(matchesInboxFilter(base, { status: "pending" })).toBe(true);
    expect(matchesInboxFilter(base, { status: "approved" })).toBe(false);
    expect(matchesInboxFilter(t({ kind: "feedback" }), { kind: "feedback" })).toBe(true);
    expect(matchesInboxFilter(base, { kind: "feedback" })).toBe(false);
  });

  it("filters by stars", () => {
    const r = (rating: number | null) => t({ rating });
    expect(matchesInboxFilter(r(5), { rating: "5" })).toBe(true);
    expect(matchesInboxFilter(r(4), { rating: "5" })).toBe(false);
    expect(matchesInboxFilter(r(4), { rating: "4up" })).toBe(true);
    expect(matchesInboxFilter(r(3), { rating: "4up" })).toBe(false);
    expect(matchesInboxFilter(r(3), { rating: "3up" })).toBe(true);
    expect(matchesInboxFilter(r(2), { rating: "low" })).toBe(true);
    expect(matchesInboxFilter(r(1), { rating: "low" })).toBe(true);
    expect(matchesInboxFilter(r(3), { rating: "low" })).toBe(false);
    expect(matchesInboxFilter(r(null), { rating: "low" })).toBe(false);
    expect(matchesInboxFilter(r(null), { rating: "none" })).toBe(true);
    expect(matchesInboxFilter(r(1), { rating: "none" })).toBe(false);
  });

  it("filters by source and tag, ignoring the tag's case", () => {
    expect(matchesInboxFilter(base, { source: "form" })).toBe(true);
    expect(matchesInboxFilter(base, { source: "csv" })).toBe(false);
    expect(matchesInboxFilter(base, { tag: "pricing" })).toBe(true);
    expect(matchesInboxFilter(base, { tag: "Price" })).toBe(false);
  });

  it("treats the main form as form answers with no form id, and imports as no form", () => {
    expect(matchesInboxFilter(base, { form: "main" })).toBe(true);
    expect(matchesInboxFilter(t({ source: "csv" }), { form: "main" })).toBe(false);
    expect(matchesInboxFilter(t({ formId: "abc123" }), { form: "main" })).toBe(false);
    expect(matchesInboxFilter(t({ formId: "abc123" }), { form: "abc123" })).toBe(true);
    expect(matchesInboxFilter(base, { form: "abc123" })).toBe(false);
  });

  it("filters text against video", () => {
    const video = t({ videoUrl: "https://youtu.be/x" });
    expect(matchesInboxFilter(video, { media: "video" })).toBe(true);
    expect(matchesInboxFilter(video, { media: "text" })).toBe(false);
    expect(matchesInboxFilter(base, { media: "text" })).toBe(true);
  });

  it("searches the words, name, role, company and email", () => {
    for (const q of ["five MINUTES", "lovelace", "cto", "engines ltd", "ada@engines"]) expect(matchesInboxFilter(base, { q })).toBe(true);
    expect(matchesInboxFilter(base, { q: "babbage" })).toBe(false);
    expect(matchesInboxFilter(base, { q: "   " })).toBe(true);
  });

  it("needs every filter to match", () => {
    expect(matchesInboxFilter(base, { status: "pending", rating: "5", tag: "onboarding", q: "setup" })).toBe(true);
    expect(matchesInboxFilter(base, { status: "pending", rating: "5", tag: "onboarding", q: "nope" })).toBe(false);
  });
});

describe("inboxFilterSchema", () => {
  it("reads query parameters and rejects unknown values", () => {
    expect(inboxFilterSchema.parse({ status: "approved", rating: "4up", form: "main", q: " hi " })).toEqual({ status: "approved", rating: "4up", form: "main", q: "hi" });
    expect(inboxFilterSchema.safeParse({ rating: "6" }).success).toBe(false);
    expect(inboxFilterSchema.safeParse({ source: "twitter" }).success).toBe(false);
    expect(inboxFilterSchema.safeParse({ form: "../x" }).success).toBe(false);
  });
});

describe("tagsInUse", () => {
  it("lists each tag once, most used first, keeping the first spelling", () => {
    expect(tagsInUse([{ tags: ["b", "A"] }, { tags: ["a", "c"] }, { tags: ["C", "a"] }])).toEqual(["A", "c", "b"]);
    expect(tagsInUse([])).toEqual([]);
  });
});

describe("bulkActionSchema", () => {
  it("needs a tag for tag actions", () => {
    expect(bulkActionSchema.safeParse({ ids: ["a"], action: "approve" }).success).toBe(true);
    expect(bulkActionSchema.safeParse({ ids: ["a"], action: "addTag" }).success).toBe(false);
    expect(bulkActionSchema.safeParse({ ids: ["a"], action: "addTag", tag: " vip " }).data?.tag).toBe("vip");
  });

  it("takes between 1 and 100 testimonials", () => {
    expect(bulkActionSchema.safeParse({ ids: [], action: "hide" }).success).toBe(false);
    expect(bulkActionSchema.safeParse({ ids: Array.from({ length: 101 }, (_, i) => `id${i}`), action: "hide" }).success).toBe(false);
    expect(bulkActionSchema.safeParse({ ids: ["bad id!"], action: "hide" }).success).toBe(false);
  });
});
