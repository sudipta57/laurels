import { describe, expect, it } from "vitest";
import { wallSettingsSchema } from "./schemas.ts";
import { selectForWall, type SelectableTestimonial } from "./select.ts";

const item = (id: string, extra: Partial<SelectableTestimonial> = {}): SelectableTestimonial => ({
  id,
  favourite: false,
  createdAt: `2026-01-0${id.length}T00:00:00.000Z`,
  rating: null,
  videoUrl: null,
  tags: [],
  formId: null,
  ...extra,
});
const ids = (xs: SelectableTestimonial[]) => xs.map((x) => x.id);
const s = (o: Record<string, unknown> = {}) => wallSettingsSchema.parse(o);

describe("selectForWall", () => {
  const all = [
    item("a", { createdAt: "2026-01-01T00:00:00Z", tags: ["Launch"], rating: 5 }),
    item("b", { createdAt: "2026-01-03T00:00:00Z", videoUrl: "https://youtu.be/x", rating: 2, formId: "launch1" }),
    item("c", { createdAt: "2026-01-02T00:00:00Z", favourite: true, tags: ["pricing"] }),
  ];

  it("auto: favourites first, then newest, and nothing else by default", () => {
    expect(ids(selectForWall(all, s()))).toEqual(["c", "b", "a"]);
  });

  it("auto: filters by tag (any, ignoring case), form, rating and media", () => {
    expect(ids(selectForWall(all, s({ tags: ["launch", "pricing"] })))).toEqual(["c", "a"]);
    expect(ids(selectForWall(all, s({ forms: ["launch1"] })))).toEqual(["b"]);
    expect(ids(selectForWall(all, s({ forms: ["main"] })))).toEqual(["c", "a"]);
    // Unrated testimonials stay when a minimum rating is set.
    expect(ids(selectForWall(all, s({ minRating: 4 })))).toEqual(["c", "a"]);
    expect(ids(selectForWall(all, s({ media: "video" })))).toEqual(["b"]);
    expect(ids(selectForWall(all, s({ media: "text" })))).toEqual(["c", "a"]);
    expect(ids(selectForWall(all, s({ onlyFavourites: true })))).toEqual(["c"]);
  });

  it("manual: only the picked ones, in that order, skipping missing or repeated ids", () => {
    expect(ids(selectForWall(all, s({ pick: "manual", ids: ["a", "gone", "b", "a"], tags: ["nope"] })))).toEqual(["a", "b"]);
  });

  it("limits how many are shown", () => {
    expect(ids(selectForWall(all, s({ limit: 2 })))).toEqual(["c", "b"]);
    expect(ids(selectForWall(all, s({ pick: "manual", ids: ["a", "b", "c"], limit: 1 })))).toEqual(["a"]);
    // Summaries count everything.
    expect(selectForWall(all, s({ layout: "badge", limit: 1 }))).toHaveLength(3);
    expect(selectForWall(all, s({ layout: "avatars", limit: 1 }))).toHaveLength(3);
  });

  it("accepts dates as well as strings", () => {
    const rows = [item("x", { createdAt: new Date("2026-01-01") }), item("y", { createdAt: new Date("2026-02-01") })];
    expect(ids(selectForWall(rows, s()))).toEqual(["y", "x"]);
  });
});
