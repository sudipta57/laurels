import { PROJECT_LIMITS } from "@laurels/shared";
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { project, projectMember, scheduledEmail, user, type Database } from "@laurels/db";
import { z } from "zod";
import { canDo, projectAccess, requireProject } from "../access.ts";
import type { Config } from "../config.ts";
import type { ApiEnv } from "./api.ts";

const ROLES = ["admin", "editor", "viewer"] as const;
const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("That email doesn't look right")),
  role: z.enum(ROLES).default("editor"),
});
const roleSchema = z.object({ role: z.enum(ROLES) });
const MAX_MEMBERS = PROJECT_LIMITS.members;
/** Invitations stop working after two weeks; an admin can send a new one. */
export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Said when someone must confirm their address first; the dashboard offers to send the link. */
export const VERIFY_FIRST = "Confirm your email address first: we'll send you a link.";

/** `verifyEmails`: the server can send confirmation links, so joining needs a confirmed address. */
export function memberApiRoutes(db: Database, config: Config, verifyEmails = false) {
  const app = new Hono<ApiEnv>();
  const inviteUrl = (token: string) => `${config.publicUrl}/app/invite/${token}`;

  /**
   * Why a pending invitation no longer works, or null when it still does: it's too old, or
   * whoever sent it isn't an admin of the project any more (removed, left or demoted).
   */
  const inviteProblem = async (m: { projectId: string; invitedBy: string | null; createdAt: Date }): Promise<string | null> => {
    if (Date.now() - m.createdAt.getTime() > INVITE_TTL_MS) return "This invitation has expired. Ask for a new one.";
    const sender = m.invitedBy ? await projectAccess(db, m.projectId, m.invitedBy) : undefined;
    if (!sender || !canDo(sender.role, "admin")) return "This invitation was taken back. Ask for a new one.";
    return null;
  };

  /** The owner, members and open invitations. Only admins see invitation links. */
  app.get("/projects/:id/members", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    const owner = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, a.p.ownerId)).get();
    const rows = await db
      .select({ m: projectMember, name: user.name })
      .from(projectMember)
      .leftJoin(user, eq(user.id, projectMember.userId))
      .where(eq(projectMember.projectId, a.p.id))
      .orderBy(projectMember.createdAt)
      .all();
    const admin = canDo(a.role, "admin");
    const me = c.get("user").id;
    return c.json({
      owner: { name: owner?.name ?? null, email: owner?.email ?? null, you: a.p.ownerId === me },
      members: rows.map(({ m, name }) => ({
        id: m.id,
        email: m.email,
        name: name ?? null,
        role: m.role,
        status: m.acceptedAt ? "joined" : Date.now() - m.createdAt.getTime() > INVITE_TTL_MS ? "expired" : "invited",
        you: m.userId === me,
        inviteUrl: admin && m.inviteToken ? inviteUrl(m.inviteToken) : null,
      })),
    });
  });

  /** Invites someone: an email goes out, and the link is returned to share another way too. */
  app.post("/projects/:id/members", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const parsed = inviteSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const { email, role } = parsed.data;
    const owner = await db.select({ email: user.email }).from(user).where(eq(user.id, a.p.ownerId)).get();
    if (owner?.email.toLowerCase() === email) return c.json({ error: "That's the project's owner" }, 400);
    const existing = await db.select({ id: projectMember.id }).from(projectMember).where(eq(projectMember.projectId, a.p.id)).all();
    if (existing.length >= MAX_MEMBERS) return c.json({ error: `Up to ${MAX_MEMBERS} people per project` }, 400);
    const dupe = await db.select().from(projectMember).where(and(eq(projectMember.projectId, a.p.id), eq(projectMember.email, email))).get();
    // An invitation that no longer works is replaced by the new one.
    if (dupe && !dupe.acceptedAt && (await inviteProblem(dupe))) await db.delete(projectMember).where(eq(projectMember.id, dupe.id)).run();
    else if (dupe) return c.json({ error: "They're already on the team or invited" }, 409);

    const token = newToken();
    const id = crypto.randomUUID();
    await db.insert(projectMember).values({ id, projectId: a.p.id, email, role, inviteToken: token, invitedBy: c.get("user").id }).run();
    // The email job sends it, through the project's own Resend key or the server's sender.
    await db
      .insert(scheduledEmail)
      .values({ id: crypto.randomUUID(), projectId: a.p.id, kind: "invite", toEmail: email, toName: null, sendAt: new Date(), sourceEventId: id })
      .onConflictDoNothing()
      .run();
    return c.json({ id, email, role, status: "invited", inviteUrl: inviteUrl(token) }, 201);
  });

  app.patch("/projects/:id/members/:mid", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const parsed = roleSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const [row] = await db
      .update(projectMember)
      .set({ role: parsed.data.role })
      .where(and(eq(projectMember.id, c.req.param("mid")), eq(projectMember.projectId, a.p.id)))
      .returning();
    return row ? c.json({ id: row.id, role: row.role }) : c.json({ error: "Not found" }, 404);
  });

  /** Admins remove anyone; anyone can leave. */
  app.delete("/projects/:id/members/:mid", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "viewer");
    if (a instanceof Response) return a;
    const m = await db.select().from(projectMember).where(and(eq(projectMember.id, c.req.param("mid")), eq(projectMember.projectId, a.p.id))).get();
    if (!m) return c.json({ error: "Not found" }, 404);
    if (m.userId !== c.get("user").id && !canDo(a.role, "admin")) return c.json({ error: "Only the project's admins can do this." }, 403);
    await db.delete(projectMember).where(eq(projectMember.id, m.id)).run();
    return c.body(null, 204);
  });

  /* ---------- Accepting ---------- */

  const findInvite = (token: string) =>
    db
      .select({ m: projectMember, projectName: project.name, ownerId: project.ownerId })
      .from(projectMember)
      .innerJoin(project, eq(project.id, projectMember.projectId))
      .where(eq(projectMember.inviteToken, token))
      .get();

  app.get("/invites/:token", async (c) => {
    const found = await findInvite(c.req.param("token"));
    if (!found) return c.json({ error: "This invitation was used already or taken back." }, 404);
    const problem = await inviteProblem(found.m);
    if (problem) return c.json({ error: problem }, 410);
    const me = c.get("user");
    return c.json({
      projectId: found.m.projectId,
      projectName: found.projectName,
      role: found.m.role,
      email: found.m.email,
      matches: me.email.toLowerCase() === found.m.email,
      // The address must be proven to be theirs, or anyone could sign up as it and join.
      needsVerification: verifyEmails && !me.emailVerified,
    });
  });

  /** Joins the project, as the account the invitation was sent to. */
  app.post("/invites/:token/accept", async (c) => {
    const found = await findInvite(c.req.param("token"));
    if (!found) return c.json({ error: "This invitation was used already or taken back." }, 404);
    const problem = await inviteProblem(found.m);
    if (problem) return c.json({ error: problem }, 410);
    const me = c.get("user");
    if (me.email.toLowerCase() !== found.m.email) {
      return c.json({ error: `This invitation is for ${found.m.email}. Sign in with that email to accept it.` }, 403);
    }
    if (found.ownerId === me.id) return c.json({ error: "You already own this project." }, 409);
    if (verifyEmails && !me.emailVerified) return c.json({ error: VERIFY_FIRST, code: "verify-email" }, 403);
    await db
      .update(projectMember)
      .set({ userId: me.id, acceptedAt: new Date(), inviteToken: null })
      .where(eq(projectMember.id, found.m.id))
      .run();
    return c.json({ projectId: found.m.projectId });
  });

  return app;
}
