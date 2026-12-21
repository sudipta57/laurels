import { describe, expect, it } from "vitest";
import { dayOf, lastDays, SINGLE_TARGET, summarizeStats } from "./stats.ts";

describe("lastDays", () => {
  it("lists UTC days up to today, oldest first", () => {
    const now = Date.parse("2026-03-01T23:30:00Z");
    expect(lastDays(3, now)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
    expect(dayOf(now)).toBe("2026-03-01");
  });
});

describe("summarizeStats", () => {
  const days = ["2026-03-01", "2026-03-02"];
  const settings = { forms: [{ id: "launch1", name: "Launch" }], widgets: [{ id: "badge", name: "Badge" }] } as never;

  it("adds up forms, walls and widgets per day, with response rates", () => {
    const s = summarizeStats(
      [
        { day: "2026-03-01", kind: "form_view", target: "main", count: 8 },
        { day: "2026-03-02", kind: "form_view", target: "main", count: 2 },
        { day: "2026-03-02", kind: "form_response", target: "main", count: 3 },
        { day: "2026-03-02", kind: "form_view", target: "launch1", count: 4 },
        { day: "2026-03-01", kind: "wall_view", target: "wall", count: 5 },
        { day: "2026-03-02", kind: "embed_view", target: "wall", count: 7 },
        { day: "2026-03-02", kind: "embed_view", target: "badge", count: 11 },
        { day: "2026-02-28", kind: "form_view", target: "main", count: 99 }, // outside the range
      ],
      settings,
      days,
    );
    expect(s.totals).toEqual({ formViews: 14, responses: 3, responseRate: 21.4, wallViews: 5, embedViews: 18 });
    expect(s.series).toEqual({ formViews: [8, 6], responses: [0, 3], views: [5, 18] });
    expect(s.forms).toEqual([
      { id: "main", name: "Main form", views: 10, responses: 3, responseRate: 30 },
      { id: "launch1", name: "Launch", views: 4, responses: 0, responseRate: 0 },
    ]);
    expect(s.walls).toEqual([
      { id: "wall", name: "Wall", pageViews: 5, embedViews: 7 },
      { id: "badge", name: "Badge", pageViews: 0, embedViews: 11 },
    ]);
  });

  it("lists every form and widget even before any visits, and keeps deleted ones that have numbers", () => {
    const s = summarizeStats([{ day: "2026-03-01", kind: "embed_view", target: "gone1", count: 2 }], settings, days);
    expect(s.forms.map((f) => [f.id, f.responseRate])).toEqual([
      ["main", null],
      ["launch1", null],
    ]);
    expect(s.walls.map((w) => w.name)).toEqual(["Wall", "Badge", "A deleted widget"]);
    expect(s.totals.responseRate).toBeNull();
  });

  it("counts single-testimonial pages and embeds together, under their own name", () => {
    const s = summarizeStats(
      [
        { day: "2026-03-01", kind: "wall_view", target: SINGLE_TARGET, count: 3 },
        { day: "2026-03-01", kind: "embed_view", target: SINGLE_TARGET, count: 2 },
      ],
      settings,
      days,
    );
    expect(s.walls.find((w) => w.id === SINGLE_TARGET)).toMatchObject({ name: "Single testimonials", pageViews: 3, embedViews: 2 });
  });
});
