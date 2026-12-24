import { Hono, type Context } from "hono";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { account, adminAction, apiKey, errorLog, project, projectMember, scheduledEmail, session, testimonial, upload, user, waitlist, type Database } from "@laurels/db";
import { isAdmin, type Config } from "../config.ts";
import type { SendAuthEmail } from "../auth.ts";
import { waitlistInviteEmail } from "../email.ts";
import type { InstanceSettings, SignupMode } from "../instance.ts";
import { planOwnerCleanup, planProjectCleanup, type MediaDeps } from "../media.ts";
import { STARTED_AT, VERSION } from "../version.ts";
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
export function adminRoutes(
  db: Database,
  config: Config,
  settings: InstanceSettings,
  opts: { sendEmail?: SendAuthEmail; media?: MediaDeps; runJob?: () => Promise<Record<"sent" | "skipped" | "failed", number>> } = {},
) {
  const { sendEmail, media } = opts;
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

  /* ---------- Accounts ---------- */

  const page = (c: Context<ApiEnv>) => ({
    limit: Math.min(Math.max(Number(c.req.query("limit")) || 50, 1), 200),
    offset: Math.max(Number(c.req.query("offset")) || 0, 0),
  });
  const likeOf = (q: string | undefined) => {
    const t = q?.trim().toLowerCase().slice(0, 100);
    return t ? `%${t.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
  };
  const iso = (ms: number | null | undefined) => (ms ? new Date(Number(ms)).toISOString() : null);

  app.get("/admin/accounts", async (c) => {
    const { limit, offset } = page(c);
    const pattern = likeOf(c.req.query("q"));
    const status = c.req.query("status");
    const where = and(
      pattern ? or(sql`lower(${user.email}) like ${pattern} escape '\\'`, sql`lower(${user.name}) like ${pattern} escape '\\'`) : undefined,
      status === "suspended" ? isNotNull(user.suspendedAt) : status === "unconfirmed" ? eq(user.emailVerified, false) : undefined,
    );
    const projects = sql<number>`(select count(*) from project p where p.owner_id = "user"."id")`;
    const testimonials = sql<number>`(select count(*) from testimonial t join project p on p.id = t.project_id where p.owner_id = "user"."id")`;
    const lastSeen = sql<number | null>`(select max(s.updated_at) from session s where s.user_id = "user"."id")`;
    const order = c.req.query("sort") === "oldest" ? asc(user.createdAt) : c.req.query("sort") === "active" ? sql`${lastSeen} desc nulls last` : desc(user.createdAt);
    const rows = await db
      .select({ u: user, projects, testimonials, lastSeen })
      .from(user)
      .where(where)
      .orderBy(order, asc(user.id))
      .limit(limit)
      .offset(offset)
      .all();
    const total = (await db.select({ n: count() }).from(user).where(where).get())?.n ?? 0;
    return c.json({
      total,
      rows: rows.map((r) => ({
        id: r.u.id,
        name: r.u.name,
        email: r.u.email,
        emailVerified: r.u.emailVerified,
        createdAt: r.u.createdAt,
        suspendedAt: r.u.suspendedAt,
        suspendedReason: r.u.suspendedReason,
        admin: isAdmin(config, r.u.email),
        projects: r.projects,
        testimonials: r.testimonials,
        lastSeen: iso(r.lastSeen),
      })),
    });
  });

  app.get("/admin/accounts/:id", async (c) => {
    const u = await db.select().from(user).where(eq(user.id, c.req.param("id"))).get();
    if (!u) return c.json({ error: "Not found" }, 404);
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const [owned, joined, providers, sessions, keys, emails] = await Promise.all([
      db
        .select({ id: project.id, name: project.name, slug: project.slug, takenDownAt: project.takenDownAt, testimonials: sql<number>`(select count(*) from testimonial t where t.project_id = "project"."id")` })
        .from(project)
        .where(eq(project.ownerId, u.id))
        .orderBy(desc(project.createdAt))
        .all(),
      db
        .select({ id: project.id, name: project.name, slug: project.slug, role: projectMember.role })
        .from(projectMember)
        .innerJoin(project, eq(project.id, projectMember.projectId))
        .where(and(eq(projectMember.userId, u.id), isNotNull(projectMember.acceptedAt)))
        .all(),
      db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, u.id)).all(),
      db.select({ n: count(), last: sql<number | null>`max(${session.updatedAt})` }).from(session).where(and(eq(session.userId, u.id), gte(session.expiresAt, new Date()))).get(),
      db.select({ n: count() }).from(apiKey).where(eq(apiKey.userId, u.id)).get(),
      db
        .select({ n: count() })
        .from(scheduledEmail)
        .innerJoin(project, eq(project.id, scheduledEmail.projectId))
        .where(and(eq(project.ownerId, u.id), eq(scheduledEmail.status, "sent"), eq(scheduledEmail.viaInstance, true), gte(scheduledEmail.sentAt, monthStart)))
        .get(),
    ]);
    return c.json({
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: u.emailVerified,
      createdAt: u.createdAt,
      suspendedAt: u.suspendedAt,
      suspendedReason: u.suspendedReason,
      admin: isAdmin(config, u.email),
      owned,
      joined,
      signIn: [...new Set(providers.map((p) => (p.providerId === "credential" ? "password" : p.providerId)))],
      activeSessions: sessions?.n ?? 0,
      lastSeen: iso(sessions?.last),
      apiKeys: keys?.n ?? 0,
      emailsThisMonth: emails?.n ?? 0,
      emailMonthlyCap: config.emailMonthlyCap,
    });
  });

  /** The account an admin acts on; never another admin (take them out of ADMIN_EMAILS first). */
  const target = async (c: Context<ApiEnv>) => {
    const u = await db.select().from(user).where(eq(user.id, c.req.param("id")!)).get();
    if (!u) return c.json({ error: "Not found" }, 404);
    if (isAdmin(config, u.email)) return c.json({ error: "That's an admin account. Take it out of ADMIN_EMAILS first." }, 400);
    return u;
  };

  app.post("/admin/accounts/:id/suspend", async (c) => {
    const u = await target(c);
    if (u instanceof Response) return u;
    const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown };
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (!reason) return c.json({ error: "Say why, for the other admins." }, 400);
    await db.update(user).set({ suspendedAt: new Date(), suspendedReason: reason }).where(eq(user.id, u.id)).run();
    // Signed out everywhere; API keys and AI apps are refused from their next call.
    await db.delete(session).where(eq(session.userId, u.id)).run();
    await log(c, "account.suspend", u.email, { reason });
    return c.json({ ok: true });
  });

  app.post("/admin/accounts/:id/unsuspend", async (c) => {
    const u = await target(c);
    if (u instanceof Response) return u;
    await db.update(user).set({ suspendedAt: null, suspendedReason: null }).where(eq(user.id, u.id)).run();
    await log(c, "account.unsuspend", u.email);
    return c.json({ ok: true });
  });

  app.post("/admin/accounts/:id/sign-out", async (c) => {
    const u = await target(c);
    if (u instanceof Response) return u;
    const gone = await db.delete(session).where(eq(session.userId, u.id)).returning({ id: session.id }).all();
    await log(c, "account.signOut", u.email, { sessions: gone.length });
    return c.json({ signedOut: gone.length });
  });

  /** For someone whose confirmation email never arrives. */
  app.post("/admin/accounts/:id/confirm-email", async (c) => {
    const u = await target(c);
    if (u instanceof Response) return u;
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, u.id)).run();
    await log(c, "account.confirmEmail", u.email);
    return c.json({ ok: true });
  });

  /** Deletes the account the same way "Delete account" does: its projects, testimonials and files go too. */
  app.delete("/admin/accounts/:id", async (c) => {
    const u = await target(c);
    if (u instanceof Response) return u;
    const body = (await c.req.json().catch(() => ({}))) as { confirm?: unknown };
    if (typeof body.confirm !== "string" || body.confirm.trim().toLowerCase() !== u.email.toLowerCase()) {
      return c.json({ error: "Type the account's email address to confirm." }, 400);
    }
    const files = media ? await planOwnerCleanup(db, media, u.id) : null;
    const owned = await db.select({ n: count() }).from(project).where(eq(project.ownerId, u.id)).get();
    await db.delete(user).where(eq(user.id, u.id)).run();
    await files?.().catch((err: unknown) => console.error("[laurels] couldn't delete a deleted account's files", err));
    await log(c, "account.delete", u.email, { projects: owned?.n ?? 0 });
    return c.body(null, 204);
  });

  /* ---------- Projects ---------- */

  app.get("/admin/projects", async (c) => {
    const { limit, offset } = page(c);
    const pattern = likeOf(c.req.query("q"));
    const where = and(
      pattern ? or(sql`lower(${project.name}) like ${pattern} escape '\\'`, sql`${project.slug} like ${pattern} escape '\\'`, sql`lower(${user.email}) like ${pattern} escape '\\'`) : undefined,
      c.req.query("status") === "down" ? isNotNull(project.takenDownAt) : undefined,
    );
    const since = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
    const testimonials = sql<number>`(select count(*) from testimonial t where t.project_id = "project"."id")`;
    const pending = sql<number>`(select count(*) from testimonial t where t.project_id = "project"."id" and t.status = 'pending')`;
    const uploads = sql<number>`(select count(*) from upload u where u.project_id = "project"."id")`;
    const views = sql<number>`(select coalesce(sum(d.count), 0) from daily_count d where d.project_id = "project"."id" and d.kind in ('wall_view', 'embed_view') and d.day >= ${since})`;
    const order = c.req.query("sort") === "testimonials" ? desc(testimonials) : c.req.query("sort") === "views" ? desc(views) : desc(project.createdAt);
    const rows = await db
      .select({ p: project, ownerEmail: user.email, ownerSuspendedAt: user.suspendedAt, testimonials, pending, uploads, views })
      .from(project)
      .innerJoin(user, eq(user.id, project.ownerId))
      .where(where)
      .orderBy(order, asc(project.id))
      .limit(limit)
      .offset(offset)
      .all();
    const total = (await db.select({ n: count() }).from(project).innerJoin(user, eq(user.id, project.ownerId)).where(where).get())?.n ?? 0;
    return c.json({
      total,
      rows: rows.map((r) => ({
        id: r.p.id,
        name: r.p.name,
        slug: r.p.slug,
        createdAt: r.p.createdAt,
        ownerId: r.p.ownerId,
        ownerEmail: r.ownerEmail,
        ownerSuspended: Boolean(r.ownerSuspendedAt),
        takenDownAt: r.p.takenDownAt,
        takenDownReason: r.p.takenDownReason,
        testimonials: r.testimonials,
        pending: r.pending,
        uploads: r.uploads,
        views30d: r.views,
        wallUrl: `${config.publicUrl}/w/${r.p.slug}`,
      })),
    });
  });

  const projectOf = async (c: Context<ApiEnv>) => (await db.select().from(project).where(eq(project.id, c.req.param("id")!)).get()) ?? c.json({ error: "Not found" }, 404);

  app.post("/admin/projects/:id/take-down", async (c) => {
    const p = await projectOf(c);
    if (p instanceof Response) return p;
    const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown };
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (!reason) return c.json({ error: "Say why: the project's team sees it." }, 400);
    await db.update(project).set({ takenDownAt: new Date(), takenDownReason: reason }).where(eq(project.id, p.id)).run();
    await log(c, "project.takeDown", p.slug, { reason });
    return c.json({ ok: true });
  });

  app.post("/admin/projects/:id/restore", async (c) => {
    const p = await projectOf(c);
    if (p instanceof Response) return p;
    await db.update(project).set({ takenDownAt: null, takenDownReason: null }).where(eq(project.id, p.id)).run();
    await log(c, "project.restore", p.slug);
    return c.json({ ok: true });
  });

  app.delete("/admin/projects/:id", async (c) => {
    const p = await projectOf(c);
    if (p instanceof Response) return p;
    const body = (await c.req.json().catch(() => ({}))) as { confirm?: unknown };
    if (typeof body.confirm !== "string" || body.confirm.trim().toLowerCase() !== p.slug) return c.json({ error: "Type the project's link name to confirm." }, 400);
    const files = media ? await planProjectCleanup(db, media, p.id) : null;
    await db.delete(project).where(eq(project.id, p.id)).run();
    await files?.().catch((err: unknown) => console.error("[laurels] couldn't delete a deleted project's files", err));
    await log(c, "project.delete", p.slug);
    return c.body(null, 204);
  });

  /* ---------- The email queue ---------- */

  const EMAIL_KINDS = ["request", "reminder", "thanks", "invite", "ask", "ask_reminder"] as const;
  const EMAIL_STATUSES = ["pending", "sent", "skipped", "failed"] as const;

  app.get("/admin/emails", async (c) => {
    const { limit, offset } = page(c);
    const status = EMAIL_STATUSES.find((s) => s === c.req.query("status"));
    const kind = EMAIL_KINDS.find((k) => k === c.req.query("kind"));
    const pattern = likeOf(c.req.query("q"));
    const where = and(
      status ? eq(scheduledEmail.status, status) : undefined,
      kind ? eq(scheduledEmail.kind, kind) : undefined,
      pattern ? or(sql`lower(${scheduledEmail.toEmail}) like ${pattern} escape '\\'`, sql`${project.slug} like ${pattern} escape '\\'`) : undefined,
    );
    // Waiting ones by when they go out; the rest newest first.
    const order = status === "pending" ? asc(scheduledEmail.sendAt) : desc(sql`coalesce(${scheduledEmail.sentAt}, ${scheduledEmail.sendAt})`);
    const rows = await db
      .select({
        id: scheduledEmail.id,
        kind: scheduledEmail.kind,
        toEmail: scheduledEmail.toEmail,
        status: scheduledEmail.status,
        note: scheduledEmail.note,
        sendAt: scheduledEmail.sendAt,
        sentAt: scheduledEmail.sentAt,
        viaInstance: scheduledEmail.viaInstance,
        projectId: project.id,
        projectName: project.name,
        projectSlug: project.slug,
      })
      .from(scheduledEmail)
      .innerJoin(project, eq(project.id, scheduledEmail.projectId))
      .where(where)
      .orderBy(order, asc(scheduledEmail.id))
      .limit(limit)
      .offset(offset)
      .all();
    const total = (await db.select({ n: count() }).from(scheduledEmail).innerJoin(project, eq(project.id, scheduledEmail.projectId)).where(where).get())?.n ?? 0;
    const byStatus = await db.select({ status: scheduledEmail.status, n: count() }).from(scheduledEmail).groupBy(scheduledEmail.status).all();
    const overdue = (await db.select({ n: count() }).from(scheduledEmail).where(and(eq(scheduledEmail.status, "pending"), lte(scheduledEmail.sendAt, new Date(Date.now() - 30 * 60 * 1000)))).get())?.n ?? 0;
    return c.json({ total, rows, byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])), overdue });
  });

  const pickIds = async (c: Context<ApiEnv>) => {
    const body = (await c.req.json().catch(() => ({}))) as { ids?: unknown };
    return Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  };

  /** Puts failed or skipped emails back in the queue, to go out on the job's next run. */
  app.post("/admin/emails/retry", async (c) => {
    const ids = await pickIds(c);
    if (!ids.length) return c.json({ error: "Pick an email." }, 400);
    const rows = await db
      .update(scheduledEmail)
      .set({ status: "pending", note: null, sendAt: new Date(), sentAt: null })
      .where(and(inArray(scheduledEmail.id, ids), inArray(scheduledEmail.status, ["failed", "skipped"])))
      .returning({ id: scheduledEmail.id })
      .all();
    await log(c, "emails.retry", `${rows.length} emails`, { ids: rows.map((r) => r.id) });
    return c.json({ changed: rows.length });
  });

  app.post("/admin/emails/cancel", async (c) => {
    const ids = await pickIds(c);
    if (!ids.length) return c.json({ error: "Pick an email." }, 400);
    const rows = await db
      .update(scheduledEmail)
      .set({ status: "skipped", note: "Cancelled by the server's admins" })
      .where(and(inArray(scheduledEmail.id, ids), eq(scheduledEmail.status, "pending")))
      .returning({ id: scheduledEmail.id })
      .all();
    await log(c, "emails.cancel", `${rows.length} emails`, { ids: rows.map((r) => r.id) });
    return c.json({ changed: rows.length });
  });

  /** Runs the scheduled job now instead of waiting for the next run. */
  app.post("/admin/jobs/run", async (c) => {
    if (!opts.runJob) return c.json({ error: "Not available on this server." }, 400);
    const result = await opts.runJob();
    await log(c, "job.run", null, result);
    return c.json(result);
  });

  /* ---------- Health ---------- */

  app.get("/admin/health", async (c) => {
    const tables = ["user", "project", "testimonial", "scheduled_email", "upload", "waitlist", "webhook", "api_key", "session", "daily_count", "error_log", "admin_action"] as const;
    const rows: Record<string, number> = {};
    for (const t of tables) rows[t] = Number((await db.get<{ n: number }>(sql.raw(`select count(*) as n from "${t}"`)))?.n ?? 0);
    // SQLite and D1 both answer these; if one ever doesn't, the size is just left out.
    let dbBytes: number | null = null;
    try {
      const pc = await db.get<{ page_count: number }>(sql`pragma page_count`);
      const ps = await db.get<{ page_size: number }>(sql`pragma page_size`);
      if (pc && ps) dbBytes = Number(pc.page_count) * Number(ps.page_size);
    } catch {
      dbBytes = null;
    }
    const day = new Date(Date.now() - DAY);
    const [errors24h, overdue, uploadsUsed] = await Promise.all([
      db.select({ n: count() }).from(errorLog).where(gte(errorLog.createdAt, day)).get(),
      db.select({ n: count() }).from(scheduledEmail).where(and(eq(scheduledEmail.status, "pending"), lte(scheduledEmail.sendAt, new Date(Date.now() - 30 * 60 * 1000)))).get(),
      db.select({ store: upload.store, n: count() }).from(upload).where(isNotNull(upload.usedAt)).groupBy(upload.store).all(),
    ]);
    const lastJob = await settings.lastJob();
    return c.json({
      version: VERSION,
      startedAt: STARTED_AT.toISOString(),
      runtime: typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair === "function" ? "Cloudflare Workers" : "Node.js",
      now: new Date().toISOString(),
      lastJob,
      overdueEmails: overdue?.n ?? 0,
      errors24h: errors24h?.n ?? 0,
      database: { bytes: dbBytes, rows },
      uploads: Object.fromEntries(uploadsUsed.map((u) => [u.store, u.n])),
      setup: {
        publicUrl: config.publicUrl,
        email: config.email ? config.email.provider : null,
        storage: Boolean(config.storage),
        signIn: ["password", config.github && "github", config.google && "google"].filter(Boolean),
        encryptionKey: Boolean(config.encryptionKey),
        badge: config.badge,
        emailMonthlyCap: config.emailMonthlyCap,
        videoUploadCap: config.videoUploadCap,
        admins: config.adminEmails.length,
      },
    });
  });

  app.get("/admin/errors", async (c) => {
    const rows = await db.select().from(errorLog).orderBy(desc(errorLog.createdAt)).limit(100).all();
    return c.json(rows);
  });

  app.delete("/admin/errors", async (c) => {
    const gone = await db.delete(errorLog).returning({ id: errorLog.id }).all();
    await log(c, "errors.clear", `${gone.length} errors`);
    return c.body(null, 204);
  });

  return app;
}
