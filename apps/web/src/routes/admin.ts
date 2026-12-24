import { Hono, type Context } from "hono";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { adminAction, project, scheduledEmail, testimonial, user, waitlist, type Database } from "@laurels/db";
import { isAdmin, type Config } from "../config.ts";
import type { SendAuthEmail } from "../auth.ts";
import { waitlistInviteEmail } from "../email.ts";
import type { InstanceSettings, SignupMode } from "../instance.ts";
import type { ApiEnv } from "./api.ts";

/**
 * At most this many invitations per click. Each is an email, and a Worker on the free plan may make
 * 50 outside requests per request; the dashboard says to click again for more.
 */
export const INVITES_PER_BATCH = 40;

const DAY = 24 * 60 * 60 * 1000;
/** Resend's free plan, for the overview's "emails this month" bar. */
const RESEND_FREE_MONTHLY = 3000;

/**
 * The admin dashboard's API, under /api/admin. Only ADMIN_EMAILS, and only from a signed-in browser:
 * never with an API key or an AI app's token. Everything that changes something is logged.
 */
export function adminRoutes(db: Database, config: Config, settings: InstanceSettings, sendEmail?: SendAuthEmail) {
  const app = new Hono<ApiEnv>();

  app.use("/admin/*", async (c, next) => {
    if (c.get("authVia") !== "session" || !isAdmin(config, c.get("user").email)) return c.json({ error: "Not found" }, 404);
    await next();
  });

  const log = (c: Context<ApiEnv>, action: string, target: string | null, detail?: unknown) =>
    db
      .insert(adminAction)
      .values({ id: crypto.randomUUID(), adminEmail: c.get("user").email, action, target, detail: detail === undefined ? null : JSON.stringify(detail) })
      .run();

  /* ---------- Overview ---------- */

  app.get("/admin/overview", async (c) => {
    const now = Date.now();
    const week = new Date(now - 7 * DAY);
    const monthStart = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1));
    const n = async (q: PromiseLike<{ n: number } | undefined> | { n: number } | undefined) => (await q)?.n ?? 0;
    const day = sql<string>`strftime('%Y-%m-%d', ${waitlist.createdAt} / 1000, 'unixepoch')`;

    const [waitTotal, waitWeek, waitInvited, users, usersWeek, projects, testimonials, testimonialsWeek, emailsQueued, welcomes] = await Promise.all([
      n(db.select({ n: count() }).from(waitlist).get()),
      n(db.select({ n: count() }).from(waitlist).where(gte(waitlist.createdAt, week)).get()),
      n(db.select({ n: count() }).from(waitlist).where(isNotNull(waitlist.invitedAt)).get()),
      n(db.select({ n: count() }).from(user).get()),
      n(db.select({ n: count() }).from(user).where(gte(user.createdAt, week)).get()),
      n(db.select({ n: count() }).from(project).get()),
      n(db.select({ n: count() }).from(testimonial).get()),
      n(db.select({ n: count() }).from(testimonial).where(gte(testimonial.createdAt, week)).get()),
      n(db.select({ n: count() }).from(scheduledEmail).where(and(eq(scheduledEmail.status, "sent"), eq(scheduledEmail.viaInstance, true), gte(scheduledEmail.sentAt, monthStart))).get()),
      n(db.select({ n: count() }).from(waitlist).where(gte(waitlist.welcomedAt, monthStart)).get()),
    ]);
    const perDay = await db
      .select({ day, n: count() })
      .from(waitlist)
      .where(gte(waitlist.createdAt, new Date(now - 30 * DAY)))
      .groupBy(day)
      .orderBy(day)
      .all();
    const sources = await db
      .select({ source: waitlist.source, n: count() })
      .from(waitlist)
      .groupBy(waitlist.source)
      .orderBy(desc(count()))
      .limit(8)
      .all();

    return c.json({
      waitlist: { total: waitTotal, lastWeek: waitWeek, invited: waitInvited, perDay, sources },
      accounts: { total: users, lastWeek: usersWeek },
      projects,
      testimonials: { total: testimonials, lastWeek: testimonialsWeek },
      // Sale, Ask and team emails through the server's sender, plus waitlist welcomes. Sign-in emails
      // (confirmations, resets) and invitations aren't counted.
      emails: { thisMonth: emailsQueued + welcomes, freeMonthly: RESEND_FREE_MONTHLY },
      settings: await settings.get(),
    });
  });

  /* ---------- The waitlist ---------- */

  const statusFilter = (s: string | undefined): SQL | undefined =>
    s === "waiting" ? isNull(waitlist.invitedAt) : s === "invited" ? isNotNull(waitlist.invitedAt) : undefined;

  app.get("/admin/waitlist", async (c) => {
    const q = c.req.query("q")?.trim().toLowerCase().slice(0, 100);
    const limit = Math.min(Math.max(Number(c.req.query("limit")) || 50, 1), 200);
    const offset = Math.max(Number(c.req.query("offset")) || 0, 0);
    const pattern = q ? `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
    const where = and(
      statusFilter(c.req.query("status")),
      pattern ? or(sql`${waitlist.email} like ${pattern} escape '\\'`, sql`lower(${waitlist.name}) like ${pattern} escape '\\'`, sql`lower(${waitlist.source}) like ${pattern} escape '\\'`) : undefined,
    );
    const order = c.req.query("sort") === "newest" ? desc(waitlist.createdAt) : asc(waitlist.createdAt);
    // Each person's place in line, counted from the oldest, whatever the filter.
    const position = sql<number>`(select count(*) from waitlist w2 where w2.created_at <= "waitlist"."created_at")`;
    const rows = await db.select({ row: waitlist, position }).from(waitlist).where(where).orderBy(order, asc(waitlist.id)).limit(limit).offset(offset).all();
    const total = (await db.select({ n: count() }).from(waitlist).where(where).get())?.n ?? 0;
    return c.json({ total, rows: rows.map((r) => ({ ...r.row, position: r.position })) });
  });

  /** Lets people in: those picked, or the next ones in line. Emails each one a sign-up link. */
  app.post("/admin/waitlist/invite", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { ids?: unknown; next?: unknown };
    let rows;
    if (Array.isArray(body.ids)) {
      const ids = body.ids.filter((x): x is string => typeof x === "string").slice(0, INVITES_PER_BATCH);
      if (!ids.length) return c.json({ error: "Pick someone to invite." }, 400);
      rows = await db.select().from(waitlist).where(inArray(waitlist.id, ids)).all();
    } else {
      const next = Math.min(Math.max(Math.floor(Number(body.next) || 0), 1), INVITES_PER_BATCH);
      rows = await db.select().from(waitlist).where(isNull(waitlist.invitedAt)).orderBy(asc(waitlist.createdAt)).limit(next).all();
    }
    if (!rows.length) return c.json({ invited: 0, emailed: 0, failed: [] });

    const now = new Date();
    await db
      .update(waitlist)
      .set({ invitedAt: now })
      .where(and(inArray(waitlist.id, rows.map((r) => r.id)), isNull(waitlist.invitedAt)))
      .run();
    const link = `${config.publicUrl}/app/?signup`;
    let emailed = 0;
    const failed: string[] = [];
    for (const r of rows) {
      if (!sendEmail) break;
      try {
        await sendEmail({ to: r.email, ...waitlistInviteEmail({ name: r.name, link }) });
        emailed++;
      } catch {
        failed.push(r.email);
      }
    }
    await log(c, "waitlist.invite", rows.length === 1 ? rows[0]!.email : `${rows.length} people`, { ids: rows.map((r) => r.id), emailed, failed });
    return c.json({ invited: rows.length, emailed, failed, canEmail: Boolean(sendEmail) });
  });

  /** Takes an invitation back: before launch, they can no longer sign in. */
  app.post("/admin/waitlist/uninvite", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { ids?: unknown };
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
    if (!ids.length) return c.json({ error: "Pick someone." }, 400);
    const rows = await db.update(waitlist).set({ invitedAt: null }).where(inArray(waitlist.id, ids)).returning({ email: waitlist.email }).all();
    await log(c, "waitlist.uninvite", rows.length === 1 ? rows[0]!.email : `${rows.length} people`, { ids });
    return c.json({ changed: rows.length });
  });

  app.delete("/admin/waitlist/:id", async (c) => {
    const row = await db.delete(waitlist).where(eq(waitlist.id, c.req.param("id"))).returning({ email: waitlist.email }).get();
    if (!row) return c.json({ error: "Not found" }, 404);
    await log(c, "waitlist.remove", row.email);
    return c.body(null, 204);
  });

  /** Everyone on the list as a spreadsheet. */
  app.get("/admin/waitlist.csv", async (c) => {
    const rows = await db.select().from(waitlist).orderBy(asc(waitlist.createdAt)).all();
    // A cell starting with = + - @ would run as a formula in a spreadsheet: quote it.
    const cell = (v: unknown) => {
      let s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ["position", "email", "name", "note", "source", "joined", "welcomed", "invited"].join(","),
      ...rows.map((r, i) => [i + 1, r.email, r.name, r.note, r.source, r.createdAt, r.welcomedAt, r.invitedAt].map(cell).join(",")),
    ];
    await log(c, "waitlist.export", `${rows.length} people`);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="laurels-waitlist.csv"`);
    return c.body(lines.join("\r\n"));
  });

  /* ---------- Launch switch ---------- */

  app.get("/admin/settings", async (c) => c.json(await settings.get()));

  app.put("/admin/settings", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { signupMode?: unknown };
    const mode = body.signupMode;
    if (mode !== "open" && mode !== "waitlist") return c.json({ error: "signupMode must be open or waitlist" }, 400);
    const before = (await settings.get()).signupMode;
    await settings.setSignupMode(mode as SignupMode, c.get("user").email);
    if (before !== mode) await log(c, "settings.signupMode", mode, { before });
    return c.json(await settings.get());
  });

  /* ---------- What admins did ---------- */

  app.get("/admin/actions", async (c) => {
    const rows = await db.select().from(adminAction).orderBy(desc(adminAction.createdAt)).limit(100).all();
    return c.json(rows.map((r) => ({ ...r, detail: r.detail ? (JSON.parse(r.detail) as unknown) : null })));
  });

  return app;
}
