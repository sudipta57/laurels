import { and, count, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { project, testimonial, type Database, type User } from "@laurels/db";
import {
  createProjectSchema,
  defaultProjectSettings,
  projectSettingsSchema,
  testimonialStatusSchema,
  updateProjectSchema,
  updateTestimonialSchema,
} from "@laurels/shared";
import type { Auth } from "../auth.ts";
import type { Config } from "../config.ts";
import { loadWall, projectSettings, toPublic } from "../data.ts";
import { standaloneWallDocument } from "../views/export.ts";

type Env = { Variables: { user: User } };

export function apiRoutes(db: Database, auth: Auth, config: Config) {
  const api = new Hono<Env>();

  // Everything here needs a signed-in user.
  api.use("*", async (c, next) => {
    const result = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!result) return c.json({ error: "Not signed in" }, 401);
    c.set("user", result.user as User);
    await next();
  });

  const ownedProject = async (id: string, userId: string) =>
    db
      .select()
      .from(project)
      .where(and(eq(project.id, id), eq(project.ownerId, userId)))
      .get();

  const ownedTestimonial = async (id: string, userId: string) => {
    const row = await db
      .select({ t: testimonial })
      .from(testimonial)
      .innerJoin(project, eq(project.id, testimonial.projectId))
      .where(and(eq(testimonial.id, id), eq(project.ownerId, userId)))
      .get();
    return row?.t;
  };

  const projectJson = (p: typeof project.$inferSelect) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    settings: projectSettings(p),
    createdAt: p.createdAt.toISOString(),
  });

  api.get("/me", (c) => {
    const u = c.get("user");
    return c.json({ id: u.id, name: u.name, email: u.email, image: u.image });
  });

  /* ---------- Projects ---------- */

  api.get("/projects", async (c) => {
    const user = c.get("user");
    const rows = await db
      .select({
        p: project,
        total: count(testimonial.id),
        pending: sql<number>`coalesce(sum(case when ${testimonial.status} = 'pending' then 1 else 0 end), 0)`,
      })
      .from(project)
      .leftJoin(testimonial, eq(testimonial.projectId, project.id))
      .where(eq(project.ownerId, user.id))
      .groupBy(project.id)
      .orderBy(desc(project.createdAt))
      .all();
    return c.json(
      rows.map((r) => ({ ...projectJson(r.p), counts: { total: r.total, pending: Number(r.pending) } })),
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
    return c.json(projectJson(created!), 201);
  });

  api.get("/projects/:id", async (c) => {
    const p = await ownedProject(c.req.param("id"), c.get("user").id);
    if (!p) return c.json({ error: "Not found" }, 404);
    return c.json(projectJson(p));
  });

  api.patch("/projects/:id", async (c) => {
    const p = await ownedProject(c.req.param("id"), c.get("user").id);
    if (!p) return c.json({ error: "Not found" }, 404);
    const parsed = updateProjectSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);

    const current = projectSettings(p);
    const settings = projectSettingsSchema.parse({
      wall: { ...current.wall, ...parsed.data.settings?.wall },
      form: { ...current.form, ...parsed.data.settings?.form },
    });
    const [updated] = await db
      .update(project)
      .set({ name: parsed.data.name ?? p.name, settings })
      .where(eq(project.id, p.id))
      .returning();
    return c.json(projectJson(updated!));
  });

  api.delete("/projects/:id", async (c) => {
    const p = await ownedProject(c.req.param("id"), c.get("user").id);
    if (!p) return c.json({ error: "Not found" }, 404);
    await db.delete(project).where(eq(project.id, p.id)).run();
    return c.body(null, 204);
  });

  /* ---------- Inbox ---------- */

  api.get("/projects/:id/testimonials", async (c) => {
    const p = await ownedProject(c.req.param("id"), c.get("user").id);
    if (!p) return c.json({ error: "Not found" }, 404);
    const status = testimonialStatusSchema.safeParse(c.req.query("status"));
    const rows = await db
      .select()
      .from(testimonial)
      .where(
        status.success
          ? and(eq(testimonial.projectId, p.id), eq(testimonial.status, status.data))
          : eq(testimonial.projectId, p.id),
      )
      .orderBy(desc(testimonial.createdAt))
      .all();
    return c.json(
      rows.map((t) => ({
        ...toPublic(t),
        status: t.status,
        tags: t.tags,
        authorEmail: t.authorEmail,
        source: t.source,
      })),
    );
  });

  api.patch("/testimonials/:id", async (c) => {
    const t = await ownedTestimonial(c.req.param("id"), c.get("user").id);
    if (!t) return c.json({ error: "Not found" }, 404);
    const parsed = updateTestimonialSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const [updated] = await db.update(testimonial).set(parsed.data).where(eq(testimonial.id, t.id)).returning();
    return c.json({ ...toPublic(updated!), status: updated!.status, tags: updated!.tags });
  });

  api.delete("/testimonials/:id", async (c) => {
    const t = await ownedTestimonial(c.req.param("id"), c.get("user").id);
    if (!t) return c.json({ error: "Not found" }, 404);
    await db.delete(testimonial).where(eq(testimonial.id, t.id)).run();
    return c.body(null, 204);
  });

  /* ---------- Static export ---------- */

  api.get("/projects/:id/export", async (c) => {
    const p = await ownedProject(c.req.param("id"), c.get("user").id);
    if (!p) return c.json({ error: "Not found" }, 404);
    const wall = await loadWall(db, p, config.badge);
    const format = c.req.query("format") === "html" ? "html" : "json";
    c.header("Content-Disposition", `attachment; filename="${p.slug}-testimonials.${format}"`);
    if (format === "json") {
      return c.json({ project: { name: p.name, slug: p.slug }, testimonials: wall.testimonials });
    }
    return c.html(standaloneWallDocument(p.name, wall.html, wall.css));
  });

  return api;
}
