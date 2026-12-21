import { Hono, type Context } from "hono";
import { and, eq } from "drizzle-orm";
import { webhook, type Database, type Webhook } from "@laurels/db";
import { webhookInputSchema, webhookPatchSchema } from "@laurels/shared";
import type { Config } from "../config.ts";
import { requireProject } from "../access.ts";
import type { SecretBox } from "../secrets.ts";
import { newWebhookSecret, webhookUrlProblem, type Webhooks } from "../webhooks.ts";
import type { ApiEnv } from "./api.ts";

const MAX_WEBHOOKS = 5;

/** What the dashboard sees: never the secret. */
const view = (h: Webhook) => ({
  id: h.id,
  url: h.url,
  events: h.events,
  enabled: h.enabled,
  lastStatus: h.lastStatus,
  lastAt: h.lastAt?.toISOString() ?? null,
  createdAt: h.createdAt.toISOString(),
});

/** A made-up testimonial for "send a test", so receivers can see the shape. */
const SAMPLE = {
  id: "00000000-0000-4000-8000-000000000000",
  authorName: "Ana Lee",
  authorEmail: "ana@example.com",
  authorRole: "CTO",
  authorCompany: "Brightly",
  text: "This is a test from Laurels. Real events carry the testimonial here.",
  rating: 5,
};

export function webhookApiRoutes(db: Database, config: Config, box: SecretBox, hooks: Webhooks) {
  const app = new Hono<ApiEnv>();
  /** Webhooks are for the project's admins: they carry emails and private feedback out. */
  const owned = async (c: Context, hookId?: string) => {
    const a = await requireProject(c, db, c.req.param("id")!, "admin");
    if (a instanceof Response) return a;
    if (!hookId) return { p: a.p, h: null };
    const h = await db.select().from(webhook).where(and(eq(webhook.id, hookId), eq(webhook.projectId, a.p.id))).get();
    return h ? { p: a.p, h } : c.json({ error: "Not found" }, 404);
  };

  app.get("/projects/:id/webhooks", async (c) => {
    const o = await owned(c);
    if (o instanceof Response) return o;
    const rows = await db.select().from(webhook).where(eq(webhook.projectId, o.p.id)).orderBy(webhook.createdAt).all();
    return c.json(rows.map(view));
  });

  /** The secret is in this response only: it's stored encrypted and never shown again. */
  app.post("/projects/:id/webhooks", async (c) => {
    const o = await owned(c);
    if (o instanceof Response) return o;
    const parsed = webhookInputSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const problem = webhookUrlProblem(parsed.data.url, config.webhooksAllowPrivate);
    if (problem) return c.json({ error: problem }, 400);
    const existing = await db.select({ id: webhook.id }).from(webhook).where(eq(webhook.projectId, o.p.id)).all();
    if (existing.length >= MAX_WEBHOOKS) return c.json({ error: `Up to ${MAX_WEBHOOKS} webhooks per project` }, 400);
    const secret = newWebhookSecret();
    const [row] = await db
      .insert(webhook)
      .values({ id: crypto.randomUUID(), projectId: o.p.id, url: parsed.data.url, events: parsed.data.events, secret: await box.seal(secret) })
      .returning();
    return c.json({ ...view(row!), secret }, 201);
  });

  app.patch("/projects/:id/webhooks/:wid", async (c) => {
    const o = await owned(c, c.req.param("wid"));
    if (o instanceof Response) return o;
    if (!o.h) return c.json({ error: "Not found" }, 404);
    const parsed = webhookPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    if (parsed.data.url) {
      const problem = webhookUrlProblem(parsed.data.url, config.webhooksAllowPrivate);
      if (problem) return c.json({ error: problem }, 400);
    }
    const [row] = await db.update(webhook).set(parsed.data).where(eq(webhook.id, o.h.id)).returning();
    return c.json(view(row!));
  });

  app.delete("/projects/:id/webhooks/:wid", async (c) => {
    const o = await owned(c, c.req.param("wid"));
    if (o instanceof Response) return o;
    if (!o.h) return c.json({ error: "Not found" }, 404);
    await db.delete(webhook).where(eq(webhook.id, o.h.id)).run();
    return c.body(null, 204);
  });

  /** Sends a "ping" with a sample testimonial right away, and says how it went. */
  app.post("/projects/:id/webhooks/:wid/test", async (c) => {
    const o = await owned(c, c.req.param("wid"));
    if (o instanceof Response) return o;
    if (!o.h) return c.json({ error: "Not found" }, 404);
    const now = new Date();
    const payload = await hooks.payloadFor("ping", {
      ...SAMPLE,
      projectId: o.p.id,
      status: "approved",
      favourite: false,
      tags: ["test"],
      authorAvatarUrl: null,
      videoUrl: null,
      source: "form",
      sourceUrl: null,
      kind: "testimonial",
      answers: [],
      anonymous: false,
      authorWebsite: null,
      authorX: null,
      authorLinkedin: null,
      formId: null,
      highlights: [],
      rewarded: false,
      createdAt: now,
      updatedAt: now,
    });
    const status = payload ? await hooks.send(o.h, payload) : "not found";
    const ok = /^2\d\d$/.test(status);
    return c.json({ ok, status });
  });

  return app;
}
