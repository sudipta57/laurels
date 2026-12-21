import { and, eq, gte, lte, sql } from "drizzle-orm";
import { dailyCount, type Database } from "@laurels/db";
import type { ProjectSettings } from "@laurels/shared";
import type { Context } from "hono";

export type CountKind = (typeof dailyCount.$inferInsert)["kind"];

/** Today (or another time) as a UTC date: YYYY-MM-DD. */
export function dayOf(time = Date.now()): string {
  return new Date(time).toISOString().slice(0, 10);
}

const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|httpclient|go-http|java\/|okhttp|axios|node-fetch/i;

/**
 * Whether a request is a person's visit worth counting: not a bot or link preview,
 * and not a page the browser only fetched in advance (prefetch or prerender).
 */
export function isCountable(c: Context): boolean {
  const ua = c.req.header("user-agent") ?? "";
  if (!ua || BOTS.test(ua)) return false;
  const purpose = `${c.req.header("sec-purpose") ?? ""} ${c.req.header("purpose") ?? ""}`.toLowerCase();
  return !purpose.includes("prefetch") && !purpose.includes("prerender");
}

/** Adds one to today's count. One upsert, so it works on SQLite and D1 alike. */
export async function bump(db: Database, projectId: string, kind: CountKind, target: string, day = dayOf()): Promise<void> {
  await db
    .insert(dailyCount)
    .values({ projectId, day, kind, target, count: 1 })
    .onConflictDoUpdate({
      target: [dailyCount.projectId, dailyCount.day, dailyCount.kind, dailyCount.target],
      set: { count: sql`${dailyCount.count} + 1` },
    })
    .run();
}

type Row = { day: string; kind: CountKind; target: string; count: number };

export interface StatsSummary {
  /** Every day in the range, oldest first. */
  days: string[];
  totals: { formViews: number; responses: number; responseRate: number | null; wallViews: number; embedViews: number };
  /** Per day, in the same order as `days`. */
  series: { formViews: number[]; responses: number[]; views: number[] };
  forms: { id: string; name: string; views: number; responses: number; responseRate: number | null }[];
  /** The wall ("wall") and each widget. Deleted forms and widgets keep their numbers under a plain name. */
  walls: { id: string; name: string; pageViews: number; embedViews: number }[];
}

/**
 * Where views of single-testimonial pages and embeds are counted, all together.
 * Widget ids are only letters and digits, so this can't clash with one.
 */
export const SINGLE_TARGET = "single-testimonials";

const rate = (responses: number, views: number) => (views > 0 ? Math.round((responses / views) * 1000) / 10 : null);

/** Turns the stored rows into what the dashboard shows. */
export function summarizeStats(rows: Row[], settings: Pick<ProjectSettings, "forms" | "widgets">, days: string[]): StatsSummary {
  const at = new Map(days.map((d, i) => [d, i]));
  const zeros = () => days.map(() => 0);
  const series = { formViews: zeros(), responses: zeros(), views: zeros() };
  const forms = new Map<string, { views: number; responses: number }>();
  const walls = new Map<string, { pageViews: number; embedViews: number }>();
  const form = (id: string) => forms.get(id) ?? forms.set(id, { views: 0, responses: 0 }).get(id)!;
  const wall = (id: string) => walls.get(id) ?? walls.set(id, { pageViews: 0, embedViews: 0 }).get(id)!;

  // Every current form and widget is listed, even with no numbers yet; deleted ones only if they have some.
  const formNames = new Map<string, string>([["main", "Main form"], ...settings.forms.map((f): [string, string] => [f.id, f.name])]);
  for (const id of formNames.keys()) form(id);
  const wallNames = new Map<string, string>([["wall", "Wall"], ...settings.widgets.map((w): [string, string] => [w.id, w.name])]);
  for (const id of wallNames.keys()) wall(id);

  for (const r of rows) {
    const i = at.get(r.day);
    if (i === undefined) continue;
    if (r.kind === "form_view") (series.formViews[i]! += r.count), (form(r.target).views += r.count);
    if (r.kind === "form_response") (series.responses[i]! += r.count), (form(r.target).responses += r.count);
    if (r.kind === "wall_view") (series.views[i]! += r.count), (wall(r.target).pageViews += r.count);
    if (r.kind === "embed_view") (series.views[i]! += r.count), (wall(r.target).embedViews += r.count);
  }

  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const formViews = sum(series.formViews);
  const responses = sum(series.responses);
  let wallViews = 0;
  let embedViews = 0;
  for (const w of walls.values()) (wallViews += w.pageViews), (embedViews += w.embedViews);

  return {
    days,
    totals: { formViews, responses, responseRate: rate(responses, formViews), wallViews, embedViews },
    series,
    forms: [...forms].map(([id, f]) => ({ id, name: formNames.get(id) ?? "A deleted form", ...f, responseRate: rate(f.responses, f.views) })),
    walls: [...walls].map(([id, w]) => ({ id, name: wallNames.get(id) ?? (id === SINGLE_TARGET ? "Single testimonials" : "A deleted widget"), ...w })),
  };
}

/** The last `count` days up to today, oldest first. */
export function lastDays(count: number, now = Date.now()): string[] {
  return Array.from({ length: count }, (_, i) => dayOf(now - (count - 1 - i) * 86_400_000));
}

export async function loadStats(db: Database, projectId: string, settings: Pick<ProjectSettings, "forms" | "widgets">, count: number): Promise<StatsSummary> {
  const days = lastDays(count);
  const rows = await db
    .select({ day: dailyCount.day, kind: dailyCount.kind, target: dailyCount.target, count: dailyCount.count })
    .from(dailyCount)
    .where(and(eq(dailyCount.projectId, projectId), gte(dailyCount.day, days[0]!), lte(dailyCount.day, days[days.length - 1]!)))
    .all();
  return summarizeStats(rows, settings, days);
}
