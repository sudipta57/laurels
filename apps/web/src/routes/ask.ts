import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { emailOptout, project, scheduledEmail, testimonial, type Database } from "@laurels/db";
import { ASK_AGAIN_AFTER_DAYS, askSchema, projectSettingsSchema } from "@laurels/shared";
import type { Config } from "../config.ts";
import { requireProject } from "../access.ts";
import { projectSettings } from "../data.ts";
import { createRateLimiter } from "../ratelimit.ts";
import { emailFor } from "../connections.ts";
import { instanceMonthlyCap, instanceSentThisMonth, processDueEmails, type EmailDeps } from "../sales.ts";
import type { SecretBox } from "../secrets.ts";
import type { ApiEnv } from "./api.ts";

const DAY = 86_400_000;
const ASK_KINDS = ["ask", "ask_reminder"] as const;

export type SkipReason = "unsubscribed" | "already-left-one" | "recently-asked";

/** "Ask by email" from the inbox: editors send testimonial requests to people they name. */
/** `verifyEmails`: the server can send confirmation links, so its own sender needs a confirmed address. */
export function askRoutes(db: Database, config: Config, box: SecretBox, email: EmailDeps, waitUntil: (c: Context, work: Promise<unknown>) => void, verifyEmails = false) {
  const app = new Hono<ApiEnv>();
  // Per person on the team: enough for a real list, not for spamming.
  const allowAsk = createRateLimiter(10, 60 * 60 * 1000);

  /** How emails would go out: the project's own sender (no limit) or the server's (monthly cap). */
  const senderFor = async (p: typeof project.$inferSelect) => {
    const via = await emailFor(db, box, config, email, p.id);
    return { own: Boolean(via?.own), ok: Boolean(via) };
  };

  app.get("/projects/:id/ask", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const p = a.p;
    const sender = await senderFor(p);
    const recent = await db
      .select({
        id: scheduledEmail.id,
        kind: scheduledEmail.kind,
        toEmail: scheduledEmail.toEmail,
        toName: scheduledEmail.toName,
        status: scheduledEmail.status,
        note: scheduledEmail.note,
        sendAt: scheduledEmail.sendAt,
        sentAt: scheduledEmail.sentAt,
      })
      .from(scheduledEmail)
      .where(and(eq(scheduledEmail.projectId, p.id), inArray(scheduledEmail.kind, [...ASK_KINDS])))
      .orderBy(desc(scheduledEmail.createdAt))
      .limit(50)
      .all();
    // Who has answered since, by email address.
    const emails = [...new Set(recent.map((r) => r.toEmail))];
    const answered = emails.length
      ? new Set(
          (
            await db
              .select({ e: sql<string>`lower(${testimonial.authorEmail})` })
              .from(testimonial)
              .where(and(eq(testimonial.projectId, p.id), inArray(sql`lower(${testimonial.authorEmail})`, emails)))
              .all()
          ).map((r) => r.e),
        )
      : new Set<string>();
    return c.json({
      template: projectSettings(p).ask,
      sender: sender.ok ? (sender.own ? "own" : "server") : null,
      monthlyCap: sender.own ? 0 : await instanceMonthlyCap(db, config, p.ownerId),
      sentThisMonth: sender.own ? 0 : await instanceSentThisMonth(db, p.ownerId),
      recent: recent.map((r) => ({ ...r, answered: answered.has(r.toEmail) })),
    });
  });

  app.post("/projects/:id/ask", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const p = a.p;
    const parsed = askSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const { people: list, ...template } = parsed.data;
    const settings = projectSettings(p);
    if (template.form !== "main" && !settings.forms.some((f) => f.id === template.form)) return c.json({ error: "That form doesn't exist any more" }, 400);

    const sender = await senderFor(p);
    if (!sender.ok) return c.json({ error: "There's no way to send email yet. An admin can connect your own email in Connections." }, 400);
    // The server's sender, shared by everyone, only for people who proved their address.
    if (!sender.own && verifyEmails && !c.get("user").emailVerified) {
      return c.json({ error: "Confirm your email address before sending through this server: we'll send you a link.", code: "verify-email" }, 403);
    }
    if (!allowAsk(c.get("user").id)) return c.json({ error: "That's a lot of emails in an hour. Try again later." }, 429);

    const people = [...new Map(list.map((x) => [x.email, x])).values()];
    const emails = people.map((x) => x.email);
    const now = new Date();
    const [optedOut, answered, asked] = await Promise.all([
      db.select({ e: emailOptout.email }).from(emailOptout).where(and(eq(emailOptout.projectId, p.id), inArray(emailOptout.email, emails))).all(),
      db
        .select({ e: sql<string>`lower(${testimonial.authorEmail})` })
        .from(testimonial)
        .where(and(eq(testimonial.projectId, p.id), inArray(sql`lower(${testimonial.authorEmail})`, emails)))
        .all(),
      // Asked from the inbox or by a sale email lately (sent or about to be).
      db
        .select({ e: scheduledEmail.toEmail })
        .from(scheduledEmail)
        .where(
          and(
            eq(scheduledEmail.projectId, p.id),
            inArray(scheduledEmail.toEmail, emails),
            inArray(scheduledEmail.kind, ["request", "ask"]),
            or(eq(scheduledEmail.status, "pending"), eq(scheduledEmail.status, "sent")),
            gte(scheduledEmail.createdAt, new Date(now.getTime() - ASK_AGAIN_AFTER_DAYS * DAY)),
          ),
        )
        .all(),
    ]);
    const why = new Map<string, SkipReason>();
    for (const r of asked) why.set(r.e, "recently-asked");
    for (const r of answered) why.set(r.e, "already-left-one");
    for (const r of optedOut) why.set(r.e, "unsubscribed");
    const toSend = people.filter((x) => !why.has(x.email));

    const cap = sender.own ? 0 : await instanceMonthlyCap(db, config, p.ownerId, now);
    if (cap > 0 && toSend.length) {
      const left = Math.max(0, cap - (await instanceSentThisMonth(db, p.ownerId, now)));
      if (toSend.length > left) {
        return c.json(
          { error: left ? `You can send ${left} more email${left === 1 ? "" : "s"} this month. Remove some people, or ask an admin to connect your own email for no limit.` : `You've sent this month's ${cap} emails. An admin can connect your own email for no limit.` },
          400,
        );
      }
    }

    const rows = toSend.map((x) => ({
      id: crypto.randomUUID(),
      projectId: p.id,
      kind: "ask" as const,
      toEmail: x.email,
      toName: x.name,
      sendAt: now,
      details: template,
    }));
    // Cloudflare D1 allows 100 bound values per query: a few rows at a time.
    for (let i = 0; i < rows.length; i += 8) await db.insert(scheduledEmail).values(rows.slice(i, i + 8)).run();

    // The next message starts from this one.
    const next = projectSettingsSchema.safeParse({ ...settings, ask: template });
    if (next.success) await db.update(project).set({ settings: next.data }).where(eq(project.id, p.id)).run();

    // Send now rather than at the next run of the email job.
    if (rows.length) waitUntil(c, processDueEmails(db, config, box, email, now, rows.length, rows.map((r) => r.id)));
    return c.json({ queued: rows.length, skipped: people.filter((x) => why.has(x.email)).map((x) => ({ email: x.email, reason: why.get(x.email)! })) }, 201);
  });

  /** Stops a request or reminder that hasn't gone out yet. */
  app.delete("/projects/:id/ask/:emailId", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const done = await db
      .update(scheduledEmail)
      .set({ status: "skipped", note: "Cancelled" })
      .where(
        and(
          eq(scheduledEmail.id, c.req.param("emailId")),
          eq(scheduledEmail.projectId, a.p.id),
          inArray(scheduledEmail.kind, [...ASK_KINDS]),
          eq(scheduledEmail.status, "pending"),
        ),
      )
      .returning({ id: scheduledEmail.id });
    return done.length ? c.body(null, 204) : c.json({ error: "That email was already sent or cancelled" }, 404);
  });

  return app;
}
