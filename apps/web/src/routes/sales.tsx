import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { emailOptout, project, scheduledEmail, type Database } from "@laurels/db";
import { salesSecretsSchema } from "@laurels/shared";
import type { Config } from "../config.ts";
import { requireProject } from "../access.ts";
import { projectSettings } from "../data.ts";
import { formatFrom, testimonialRequestEmail } from "../email.ts";
import { createRateLimiter } from "../ratelimit.ts";
import { instanceSentThisMonth, scheduleFromSale, type EmailDeps } from "../sales.ts";
import type { SecretBox } from "../secrets.ts";
import { buyerFromEvent, verifyStripeSignature } from "../stripe.ts";
import { Layout } from "../views/layout.tsx";
import type { ApiEnv } from "./api.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Stripe webhooks and unsubscribe links (no sign-in). */
export function salesPublicRoutes(db: Database, box: SecretBox) {
  const app = new Hono();

  app.post("/webhooks/stripe/:projectId", async (c) => {
    const id = c.req.param("projectId");
    if (!UUID.test(id)) return c.json({ error: "Not found" }, 404);
    const p = await db.select().from(project).where(eq(project.id, id)).get();
    const secret = p ? await box.open(p.stripeWebhookSecret) : null;
    if (!p || !secret) return c.json({ error: "Not found" }, 404);

    const raw = await c.req.text();
    if (raw.length > 512 * 1024) return c.json({ error: "Too large" }, 413);
    if (!(await verifyStripeSignature(raw, c.req.header("stripe-signature"), secret))) {
      return c.json({ error: "Bad signature" }, 400);
    }
    let event: unknown;
    try {
      event = JSON.parse(raw);
    } catch {
      return c.json({ error: "Bad JSON" }, 400);
    }
    const sale = buyerFromEvent(event);
    if (!sale) return c.json({ received: true, ignored: true });
    const result = await scheduleFromSale(db, p, sale.buyer, sale.eventId);
    return c.json({ received: true, result });
  });

  const unsubscribeTarget = async (id: string) => {
    if (!UUID.test(id)) return null;
    return db
      .select({ e: scheduledEmail, name: project.name })
      .from(scheduledEmail)
      .innerJoin(project, eq(project.id, scheduledEmail.projectId))
      .where(eq(scheduledEmail.id, id))
      .get();
  };

  // A button, not an automatic unsubscribe: mail scanners open links in emails.
  app.get("/u/:id", async (c) => {
    const row = await unsubscribeTarget(c.req.param("id"));
    if (!row) return c.notFound();
    return c.html(
      <Layout title="Unsubscribe" noindex>
        <main class="page narrow" style="padding-top:80px">
          <h1>Stop emails from {row.name}?</h1>
          <p class="lead">You won't get any more testimonial requests from {row.name}.</p>
          <form method="post" action={`/u/${row.e.id}`}>
            <button class="btn" type="submit">Unsubscribe</button>
          </form>
        </main>
      </Layout>,
    );
  });

  // Also handles one-click unsubscribe from mail apps (List-Unsubscribe-Post).
  app.post("/u/:id", async (c) => {
    const row = await unsubscribeTarget(c.req.param("id"));
    if (!row) return c.notFound();
    await db.insert(emailOptout).values({ projectId: row.e.projectId, email: row.e.toEmail }).onConflictDoNothing().run();
    await db
      .update(scheduledEmail)
      .set({ status: "skipped", note: "Unsubscribed" })
      .where(and(eq(scheduledEmail.projectId, row.e.projectId), eq(scheduledEmail.toEmail, row.e.toEmail), eq(scheduledEmail.status, "pending")))
      .run();
    return c.html(
      <Layout title="Unsubscribed" noindex>
        <main class="page narrow" style="padding-top:80px">
          <h1>You're unsubscribed</h1>
          <p class="lead">{row.name} won't email you about testimonials again.</p>
        </main>
      </Layout>,
    );
  });

  return app;
}

/** Owner settings, status and a test email (signed in). */
export function salesApiRoutes(db: Database, config: Config, box: SecretBox, email: EmailDeps) {
  const app = new Hono<ApiEnv>();
  const allowTest = createRateLimiter(5, 60 * 60 * 1000);

  app.get("/projects/:id/sales", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    const recent = await db
      .select({
        id: scheduledEmail.id,
        kind: scheduledEmail.kind,
        toEmail: scheduledEmail.toEmail,
        status: scheduledEmail.status,
        note: scheduledEmail.note,
        sendAt: scheduledEmail.sendAt,
        sentAt: scheduledEmail.sentAt,
      })
      .from(scheduledEmail)
      .where(eq(scheduledEmail.projectId, p.id))
      .orderBy(desc(scheduledEmail.createdAt))
      .limit(25)
      .all();
    return c.json({
      webhookUrl: `${config.publicUrl}/webhooks/stripe/${p.id}`,
      stripeConnected: Boolean(p.stripeWebhookSecret),
      ownResendKey: Boolean(p.resendApiKey),
      emailFrom: p.emailFrom ?? "",
      instanceSender: Boolean(email.instance && config.email),
      monthlyCap: config.emailMonthlyCap,
      sentThisMonth: await instanceSentThisMonth(db, p.ownerId),
      recent,
    });
  });

  app.put("/projects/:id/sales/secrets", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    const parsed = salesSecretsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const { stripeWebhookSecret, resendApiKey, emailFrom } = parsed.data;
    const seal = async (v: string | undefined) => (v === undefined ? undefined : v === "" ? null : await box.seal(v));
    await db
      .update(project)
      .set({
        ...(stripeWebhookSecret !== undefined ? { stripeWebhookSecret: await seal(stripeWebhookSecret) } : {}),
        ...(resendApiKey !== undefined ? { resendApiKey: await seal(resendApiKey) } : {}),
        ...(emailFrom !== undefined ? { emailFrom: emailFrom || null } : {}),
      })
      .where(eq(project.id, p.id))
      .run();
    return c.body(null, 204);
  });

  /** Sends the request email to the signed-in owner, right away, so they can see it. */
  app.post("/projects/:id/sales/test-email", async (c) => {
    const user = c.get("user");
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    if (!allowTest(user.id)) return c.json({ error: "Too many test emails. Try again later." }, 429);
    const s = projectSettings(p).sales;
    const ownKey = await box.open(p.resendApiKey);
    const sender = ownKey && p.emailFrom ? email.byo(ownKey) : email.instance;
    const address = ownKey && p.emailFrom ? p.emailFrom : config.email ? (config.email.from.match(/<([^>]+)>/)?.[1] ?? config.email.from) : null;
    if (!sender || !address) return c.json({ error: "No email sender: add your own Resend key." }, 400);
    const msg = testimonialRequestEmail({
      projectName: p.name,
      firstName: user.name?.split(/\s+/)[0] ?? null,
      subject: s.subject,
      message: s.message,
      link: `${config.publicUrl}/c/${p.slug}`,
      unsubscribeUrl: `${config.publicUrl}/app/p/${p.id}/share`,
      reminder: false,
    });
    const result = await sender.send({ from: formatFrom(s.fromName || p.name, address), to: user.email, ...msg });
    return result.ok ? c.json({ sentTo: user.email }) : c.json({ error: result.error }, 502);
  });

  return app;
}
