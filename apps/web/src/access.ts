import { and, eq, isNotNull } from "drizzle-orm";
import { project, projectMember, testimonial, type Database, type Project, type Testimonial } from "@laurels/db";
import type { Context } from "hono";

/**
 * Who can do what in a project:
 * - viewer: reads the inbox, numbers and exports;
 * - editor: also manages testimonials, imports, walls, widgets and forms;
 * - admin: also the team, alerts, sale emails and webhooks;
 * - owner: also deletes the project. Every project has exactly one owner.
 */
export type Role = "owner" | "admin" | "editor" | "viewer";
const RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };

export function canDo(role: Role, need: Role): boolean {
  return RANK[role] >= RANK[need];
}

/** The project and the user's role in it, or undefined when they have none. */
export async function projectAccess(db: Database, projectId: string, userId: string): Promise<{ p: Project; role: Role } | undefined> {
  const p = await db.select().from(project).where(eq(project.id, projectId)).get();
  if (!p) return undefined;
  if (p.ownerId === userId) return { p, role: "owner" };
  const m = await db
    .select({ role: projectMember.role })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId), isNotNull(projectMember.acceptedAt)))
    .get();
  return m ? { p, role: m.role } : undefined;
}

const FORBIDDEN: Record<Exclude<Role, "viewer">, string> = {
  editor: "Viewers can't change this. Ask an admin to make you an editor.",
  admin: "Only the project's admins can do this.",
  owner: "Only the project's owner can do this.",
};

/**
 * For routes: the project when the signed-in user may act with at least `need`, or the
 * response to send instead (404 when they have no access at all, 403 when their role is too low).
 */
export async function requireProject(c: Context, db: Database, projectId: string, need: Role): Promise<{ p: Project; role: Role } | Response> {
  const access = await projectAccess(db, projectId, (c.get("user") as { id: string }).id);
  if (!access) return c.json({ error: "Not found" }, 404);
  if (!canDo(access.role, need)) return c.json({ error: FORBIDDEN[need as Exclude<Role, "viewer">] }, 403);
  return access;
}

/** The same for one testimonial, through its project. */
export async function requireTestimonial(c: Context, db: Database, id: string, need: Role): Promise<{ t: Testimonial; role: Role } | Response> {
  const t = await db.select().from(testimonial).where(eq(testimonial.id, id)).get();
  if (!t) return c.json({ error: "Not found" }, 404);
  const access = await requireProject(c, db, t.projectId, need);
  return access instanceof Response ? access : { t, role: access.role };
}
