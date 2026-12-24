import { and, count, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { etag } from "hono/etag";
import { apiKey, dailyCount, project, projectMember, testimonial, type Database, type Testimonial, type User } from "@laurels/db";
import {
  bulkActionSchema,
  createKeySchema,
  inboxFilterSchema,
  matchesInboxFilter,
  createProjectSchema,
  defaultProjectSettings,
  formChanged,
  projectSettingsSchema,
  setupProgress,
  updateProjectSchema,
  updateTestimonialSchema,
  type SetupSettings,
  type WebhookEvent,
} from "@laurels/shared";
import { sendAlerts } from "../alerts.ts";
import { createKey, userFromBearer } from "../apikeys.ts";
import type { Auth } from "../auth.ts";
import { ACCOUNT_SUSPENDED, CONFIRM_INVITED, isAdmin, WAITLIST_CLOSED, type Config } from "../config.ts";
import { appAccess } from "../instance.ts";
import { requireProject, requireTestimonial, type Role } from "../access.ts";
import { loadWall, projectSettings, toInboxItem, toPublic } from "../data.ts";
import { loadStats } from "../stats.ts";
import { importRoutes } from "./imports.ts";
import { planProjectCleanup, planUploadCleanup, type Cleanup, type MediaDeps } from "../media.ts";
import { standaloneWallDocument } from "../views/export.ts";

export type ApiEnv = { Variables: { user: User; authVia: "session" | "key" | "mcp" } };

/**
 * In-process callers that already know who the user is (the MCP server) pass the user
 * on `env` under this key. A symbol can't arrive over HTTP, so this is unreachable from outside.
 */
export const INTERNAL_USER = Symbol("laurels.internalUser");

export function apiRoutes(
  db: Database,
  auth: Auth,
  config: Config,
  extra: Hono<ApiEnv>[] = [],
  /** Tells webhooks about a testimonial event (once per testimonial for a list), in the background. */
  emit: (c: Context, type: WebhookEvent, t: Testimonial | Testimonial[]) => void = () => {},
  /** Uploaded files to delete with what shows them, after the response. */
  media?: { deps: MediaDeps; later: (c: Context, work: Promise<unknown>) => void },
) {
  /** Deletes the planned files in the background, once the rows are gone. */
  const clean = (c: Context, run: Cleanup) => media?.later(c, run());
  const api = new Hono<ApiEnv>();

  // Everything here needs a signed-in user: a browser session or a personal API key.
  api.use("*", async (c, next) => {
    const internal = (c.env as Record<symbol, unknown> | undefined)?.[INTERNAL_USER] as User | undefined;
    if (internal) {
      c.set("user", internal);
      c.set("authVia", "mcp");
      return next();
    }
    const authHeader = c.req.header("authorization");
    if (authHeader) {
      const keyUser = await userFromBearer(db, authHeader);
      if (!keyUser) return c.json({ error: "Invalid API key" }, 401);
      c.set("user", keyUser);
      c.set("authVia", "key");
      return next();
    }
    const result = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!result) return c.json({ error: "Not signed in" }, 401);
    c.set("user", result.user as User);
    c.set("authVia", "session");
    await next();
  });

  // While the waitlist is on, only admins and invited people get past here, whichever way they signed in.
  api.use("*", async (c, next) => {
    const access = await appAccess(db, config, c.get("user"));
    if (access === "suspended") return c.json({ error: ACCOUNT_SUSPENDED, code: "suspended" }, 403);
    if (access === "waitlist") return c.json({ error: WAITLIST_CLOSED, code: "waitlist" }, 403);
    // They may still see who they are, to show the "confirm your email" banner.
    if (access === "verify-email" && c.req.path !== "/api/me") return c.json({ error: CONFIRM_INVITED, code: "verify-email" }, 403);
    await next();
  });

  /* ---------- API keys (managed from a browser session only) ---------- */

  api.use("/keys/*", async (c, next) => {
    if (c.get("authVia") !== "session") return c.json({ error: "Manage API keys from the dashboard." }, 403);
    await next();
  });
  api.use("/keys", async (c, next) => {
    if (c.get("authVia") !== "session") return c.json({ error: "Manage API keys from the dashboard." }, 403);
    await next();
  });

  api.get("/keys", async (c) => {
    const rows = await db
      .select({ id: apiKey.id, name: apiKey.name, prefix: apiKey.prefix, createdAt: apiKey.createdAt, lastUsedAt: apiKey.lastUsedAt })
      .from(apiKey)
      .where(eq(apiKey.userId, c.get("user").id))
      .orderBy(desc(apiKey.createdAt))
      .all();
    return c.json(rows);
  });

  api.post("/keys", async (c) => {
    const parsed = createKeySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const existing = await db.select({ n: count() }).from(apiKey).where(eq(apiKey.userId, c.get("user").id)).get();
    if ((existing?.n ?? 0) >= 20) return c.json({ error: "You can have up to 20 keys. Delete one first." }, 400);
    const { token, key } = await createKey(db, c.get("user").id, parsed.data.name);
    return c.json({ id: key.id, name: key.name, prefix: key.prefix, createdAt: key.createdAt, token }, 201);
  });

  api.delete("/keys/:id", async (c) => {
    await db
      .delete(apiKey)
      .where(and(eq(apiKey.id, c.req.param("id")), eq(apiKey.userId, c.get("user").id)))
      .run();
    return c.body(null, 204);
  });

  const projectJson = (p: typeof project.$inferSelect, role: Role) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    /** The signed-in user's role here, so the dashboard shows only what they can do. */
    role,
    settings: projectSettings(p),
    createdAt: p.createdAt.toISOString(),
    /** Set when the server's admins took its public pages down, with their reason. */
    takenDown: p.takenDownAt ? { at: p.takenDownAt.toISOString(), reason: p.takenDownReason } : null,
  });

  api.get("/me", (c) => {
    const u = c.get("user");
    return c.json({ id: u.id, name: u.name, email: u.email, image: u.image, admin: isAdmin(config, u.email) });
  });

  /* ---------- Projects ---------- */

  api.get("/projects", async (c) => {
    const user = c.get("user");
    // Projects they own, and those they've joined.
    const joined = await db
      .select({ projectId: projectMember.projectId, role: projectMember.role })
      .from(projectMember)
      .where(and(eq(projectMember.userId, user.id), isNotNull(projectMember.acceptedAt)))
      .all();
    const roles = new Map<string, Role>(joined.map((m) => [m.projectId, m.role]));
    const rows = await db
      .select({
        p: project,
        total: count(testimonial.id),
        pending: sql<number>`coalesce(sum(case when ${testimonial.status} = 'pending' then 1 else 0 end), 0)`,
      })
      .from(project)
      .leftJoin(testimonial, eq(testimonial.projectId, project.id))
      .where(roles.size ? or(eq(project.ownerId, user.id), inArray(project.id, [...roles.keys()])) : eq(project.ownerId, user.id))
      .groupBy(project.id)
      .orderBy(desc(project.createdAt))
      .all();
    return c.json(
      rows.map((r) => ({ ...projectJson(r.p, r.p.ownerId === user.id ? "owner" : (roles.get(r.p.id) ?? "viewer")), counts: { total: r.total, pending: Number(r.pending) } })),
    );
  });

  api.post("/projects", async (c) => {
    const user = c.get("user");
    const parsed = createProjectSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);

    const taken = await db.select({ id: project.id }).from(project).where(eq(project.slug, parsed.data.slug)).get();
    if (taken) return c.json({ error: "That link name is already taken" }, 409);

    const [created] = await db
      .insert(project)
      .values({
        id: crypto.randomUUID(),
        ownerId: user.id,
        name: parsed.data.name,
        slug: parsed.data.slug,
        settings: defaultProjectSettings(),
      })
      .returning();
    return c.json(projectJson(created!, "owner"), 201);
  });

  api.get("/projects/:id", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    return c.json(projectJson(a.p, a.role));
  });

  api.patch("/projects/:id", async (c) => {
    const parsed = updateProjectSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    // Alerts and sale emails reach outside services, so only admins change them.
    const needsAdmin = parsed.data.settings?.alerts !== undefined || parsed.data.settings?.sales !== undefined;
    const a = await requireProject(c, db, c.req.param("id"), needsAdmin ? "admin" : "editor");
    if (a instanceof Response) return a;
    const p = a.p;

    const current = projectSettings(p);
    const merged = projectSettingsSchema.safeParse({
      wall: { ...current.wall, ...parsed.data.settings?.wall },
      form: { ...current.form, ...parsed.data.settings?.form },
      forms: parsed.data.settings?.forms ?? current.forms,
      widgets: parsed.data.settings?.widgets ?? current.widgets,
      alerts: { ...current.alerts, ...parsed.data.settings?.alerts },
      sales: { ...current.sales, ...parsed.data.settings?.sales },
      richResults: { ...current.richResults, ...parsed.data.settings?.richResults },
      ask: { ...current.ask, ...parsed.data.settings?.ask },
      setup: setupAfter(current.setup, parsed.data.settings),
    });
    if (!merged.success) return c.json({ error: merged.error.issues[0]?.message ?? "Invalid settings" }, 400);
    const settings = merged.data;
    const [updated] = await db
      .update(project)
      .set({ name: parsed.data.name ?? p.name, settings })
      .where(eq(project.id, p.id))
      .returning();
    return c.json(projectJson(updated!, a.role));
  });

  /** The "Get started" guide's settings after a change. Saving a form counts as looking it over. */
  function setupAfter(current: SetupSettings, patch: { setup?: Record<string, unknown>; form?: unknown; forms?: unknown } | undefined) {
    const next: Record<string, unknown> = { ...current, ...patch?.setup };
    if ((patch?.form !== undefined || patch?.forms !== undefined) && Array.isArray(next.done) && !next.done.includes("form")) next.done = [...next.done, "form"];
    return next;
  }

  api.delete("/projects/:id", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "owner");
    if (a instanceof Response) return a;
    // Plan first: the project's own bucket details go with it.
    const files = media ? await planProjectCleanup(db, media.deps, a.p.id) : null;
    await db.delete(project).where(eq(project.id, a.p.id)).run();
    if (files) clean(c, files);
    return c.body(null, 204);
  });

  /** Sends a sample alert so owners can check their Slack/Discord setup. */
  api.post("/projects/:id/alerts/test", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    const s = projectSettings(p);
    if (!s.alerts.slackWebhookUrl && !s.alerts.discordWebhookUrl) {
      return c.json({ error: "Add a Slack or Discord webhook URL and save first." }, 400);
    }
    const result = await sendAlerts(s.alerts, {
      projectName: p.name,
      authorName: "Laurels test",
      authorRole: "This is a test alert",
      text: "If you can read this, new testimonials will show up here.",
      rating: 5,
      inboxUrl: `${config.publicUrl}/app/p/${p.id}/inbox`,
    });
    return c.json(result);
  });

  /* ---------- Inbox ---------- */

  // The dashboard checks this every 20 seconds for new testimonials: when nothing changed, the answer is an empty "304 Not Modified".
  api.get("/projects/:id/testimonials", etag(), async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    const p = a.p;
    const query = c.req.query();
    const filter = inboxFilterSchema.safeParse(Object.fromEntries(Object.entries(query).filter(([, v]) => v !== "")));
    if (!filter.success) return c.json({ error: `Unknown filter: ${filter.error.issues[0]?.path.join(".") ?? "query"}` }, 400);
    const f = filter.data;
    const rows = await db
      .select()
      .from(testimonial)
      .where(f.status ? and(eq(testimonial.projectId, p.id), eq(testimonial.status, f.status)) : eq(testimonial.projectId, p.id))
      .orderBy(desc(testimonial.createdAt))
      .all();
    // The browser may keep a copy, but must ask each time whether it's still current.
    c.header("Cache-Control", "private, no-cache");
    return c.json(rows.filter((t) => matchesInboxFilter(t, f)).map(toInboxItem));
  });

  /**
   * Approve, hide, tag or delete several testimonials at once. Ids from other projects
   * are ignored. Private feedback can only be tagged or deleted, as in the inbox.
   */
  api.post("/projects/:id/testimonials/bulk", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const parsed = bulkActionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const { action, tag } = parsed.data;
    const ids = [...new Set(parsed.data.ids)];
    const rows = await db
      .select()
      .from(testimonial)
      .where(and(eq(testimonial.projectId, a.p.id), inArray(testimonial.id, ids)))
      .all();
    const forPublic = ["approve", "hide", "pending", "favourite", "unfavourite"].includes(action);
    const targets = forPublic ? rows.filter((t) => t.kind === "testimonial") : rows;

    if (action === "delete") {
      if (targets.length) {
        const files = media ? await planUploadCleanup(db, media.deps, a.p.id, targets) : null;
        await db.delete(testimonial).where(and(eq(testimonial.projectId, a.p.id), inArray(testimonial.id, targets.map((t) => t.id)))).run();
        if (files) clean(c, files);
      }
      return c.json({ changed: targets.length, skipped: ids.length - targets.length });
    }

    let changed: Testimonial[] = [];
    if (action === "addTag" || action === "removeTag") {
      const key = tag!.toLowerCase();
      for (const t of targets) {
        const has = t.tags.some((x) => x.toLowerCase() === key);
        // Ten tags at most, as in the inbox.
        const next = action === "addTag" ? (has || t.tags.length >= 10 ? null : [...t.tags, tag!]) : has ? t.tags.filter((x) => x.toLowerCase() !== key) : null;
        if (!next) continue;
        const [u] = await db.update(testimonial).set({ tags: next }).where(eq(testimonial.id, t.id)).returning();
        if (u) changed.push(u);
      }
    } else {
      const set =
        action === "approve" ? { status: "approved" as const }
        : action === "hide" ? { status: "hidden" as const }
        : action === "pending" ? { status: "pending" as const }
        : { favourite: action === "favourite" };
      const todo = targets.filter((t) => ("status" in set ? t.status !== set.status : t.favourite !== set.favourite));
      if (todo.length) {
        changed = await db
          .update(testimonial)
          .set(set)
          .where(and(eq(testimonial.projectId, a.p.id), inArray(testimonial.id, todo.map((t) => t.id))))
          .returning();
      }
      if (action === "approve" && changed.length) emit(c, "testimonial.approved", changed);
    }
    return c.json({ changed: changed.length, skipped: ids.length - changed.length, items: changed.map(toInboxItem) });
  });

  api.get("/testimonials/:id", async (c) => {
    const found = await requireTestimonial(c, db, c.req.param("id"), "viewer");
    if (found instanceof Response) return found;
    return c.json(toInboxItem(found.t));
  });

  api.patch("/testimonials/:id", async (c) => {
    const found = await requireTestimonial(c, db, c.req.param("id"), "editor");
    if (found instanceof Response) return found;
    const t = found.t;
    const parsed = updateTestimonialSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const highlights = parsed.data.highlights;
    if (highlights) {
      if (highlights.some((h) => !h.trim() || !t.text.includes(h))) return c.json({ error: "Highlights must be words from the testimonial" }, 400);
      parsed.data.highlights = [...new Set(highlights)];
    }
    const [updated] = await db.update(testimonial).set(parsed.data).where(eq(testimonial.id, t.id)).returning();
    if (updated && t.status !== "approved" && updated.status === "approved" && updated.kind === "testimonial") emit(c, "testimonial.approved", updated);
    return c.json(toInboxItem(updated!));
  });

  api.delete("/testimonials/:id", async (c) => {
    const found = await requireTestimonial(c, db, c.req.param("id"), "editor");
    if (found instanceof Response) return found;
    const t = found.t;
    const files = media ? await planUploadCleanup(db, media.deps, t.projectId, [t]) : null;
    await db.delete(testimonial).where(eq(testimonial.id, t.id)).run();
    if (files) clean(c, files);
    return c.body(null, 204);
  });

  api.route("/", importRoutes(db));
  for (const routes of extra) api.route("/", routes);

  /* ---------- Numbers ---------- */

  /** Visits, responses and views per day, for the last 7, 30 or 90 days. */
  api.get("/projects/:id/stats", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    const p = a.p;
    const days = [7, 30, 90].includes(Number(c.req.query("days"))) ? Number(c.req.query("days")) : 30;
    return c.json(await loadStats(db, p.id, projectSettings(p), days));
  });

  /** The "Get started" guide: which of its four steps are done. */
  api.get("/projects/:id/setup", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    const s = projectSettings(a.p);
    const counts = await db
      .select({
        testimonials: sql<number>`coalesce(sum(case when ${testimonial.kind} = 'testimonial' then 1 else 0 end), 0)`,
        approved: sql<number>`coalesce(sum(case when ${testimonial.kind} = 'testimonial' and ${testimonial.status} = 'approved' then 1 else 0 end), 0)`,
      })
      .from(testimonial)
      .where(eq(testimonial.projectId, a.p.id))
      .get();
    const seen = await db
      .select({ views: sql<number>`coalesce(sum(${dailyCount.count}), 0)` })
      .from(dailyCount)
      .where(and(eq(dailyCount.projectId, a.p.id), eq(dailyCount.kind, "embed_view")))
      .get();
    const facts = {
      formChanged: formChanged(s),
      testimonials: Number(counts?.testimonials ?? 0),
      approved: Number(counts?.approved ?? 0),
      embedViews: Number(seen?.views ?? 0),
    };
    // The role too, so the guide shows only for people who can act on it.
    return c.json({ ...setupProgress(facts, s.setup), role: a.role });
  });

  /* ---------- Static export ---------- */

  api.get("/projects/:id/export", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    const p = a.p;
    const wall = (await loadWall(db, p, { badge: config.badge, publicUrl: config.publicUrl }))!;
    const format = c.req.query("format") === "html" ? "html" : "json";
    c.header("Content-Disposition", `attachment; filename="${p.slug}-testimonials.${format}"`);
    if (format === "json") {
      return c.json({ project: { name: p.name, slug: p.slug }, testimonials: wall.approved() });
    }
    return c.html(standaloneWallDocument(p.name, wall.html, wall.css));
  });

  return api;
}
