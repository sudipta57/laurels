import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { connection, type Database } from "@laurels/db";
import { emailConnectionSchema, maskKey, storageConnectionSchema, storageCorsRules } from "@laurels/shared";
import { canDo, requireProject } from "../access.ts";
import type { Config } from "../config.ts";
import { emailFor, loadConnection, serverVideosUsed, storageConfigOf, type Connection, type ConnectionKind } from "../connections.ts";
import { connectionTestEmail, formatFrom } from "../email.ts";
import { createRateLimiter } from "../ratelimit.ts";
import { instanceMonthlyCap, instanceSentThisMonth, type EmailDeps } from "../sales.ts";
import type { SecretBox } from "../secrets.ts";
import { checkStorage, type Storage } from "../storage.ts";
import { webhookUrlProblem } from "../webhooks.ts";
import type { ApiEnv } from "./api.ts";

export interface ConnectionDeps {
  /** The server's own storage, if set up. */
  storage?: Storage;
  /** For calls to people's buckets (tests pass a fake S3). */
  fetch?: typeof fetch;
}

/** What the dashboard may see of a saved connection: never the secret, only the end of the key ID. */
function describe(row: Connection | null) {
  if (!row) return null;
  const d = row.details;
  return row.kind === "storage"
    ? {
        provider: row.provider,
        endpoint: d.endpoint ?? "",
        bucket: d.bucket ?? "",
        region: d.region ?? "auto",
        publicUrl: d.publicUrl ?? "",
        accessKeyId: maskKey(d.accessKeyId ?? ""),
        checkedAt: row.checkedAt,
      }
    : { provider: row.provider, from: d.from ?? "", region: d.region, accessKeyId: d.accessKeyId ? maskKey(d.accessKeyId) : undefined };
}

/** The Connections tab: a project's own storage bucket and email sender, used instead of the server's. */
export function connectionRoutes(db: Database, config: Config, box: SecretBox, email: EmailDeps, deps: ConnectionDeps) {
  const app = new Hono<ApiEnv>();
  // Each storage check makes four requests to someone else's server.
  const allowCheck = createRateLimiter(20, 60 * 60 * 1000);
  const allowTest = createRateLimiter(5, 60 * 60 * 1000);
  const fetchImpl = deps.fetch ?? fetch;

  async function save(projectId: string, kind: ConnectionKind, provider: Connection["provider"], details: Record<string, string>, secret: string, checkedAt: Date | null) {
    const sealed = await box.seal(secret);
    await db
      .insert(connection)
      .values({ id: crypto.randomUUID(), projectId, kind, provider, details, secret: sealed, checkedAt })
      .onConflictDoUpdate({ target: [connection.projectId, connection.kind], set: { provider, details, secret: sealed, checkedAt, updatedAt: new Date() } })
      .run();
  }

  /** Bucket addresses the server will call: public https only, like webhooks. */
  function addressProblem(label: string, url: string): string | null {
    const problem = webhookUrlProblem(url, config.webhooksAllowPrivate);
    return problem ? `${label}: ${problem.charAt(0).toLowerCase()}${problem.slice(1)}` : null;
  }

  app.get("/projects/:id/connections", async (c) => {
    // Editors see what's connected (forms and Ask by email depend on it); admins change it,
    // and only admins see the bucket, its address and the key's first characters.
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const p = a.p;
    const admin = canDo(a.role, "admin");
    const [storageRow, emailRow, via] = await Promise.all([loadConnection(db, p.id, "storage"), loadConnection(db, p.id, "email"), emailFor(db, box, config, email, p.id)]);
    return c.json({
      storage: {
        own: admin ? describe(storageRow) : storageRow && { provider: storageRow.provider, checkedAt: storageRow.checkedAt },
        server: Boolean(deps.storage),
        videoCap: deps.storage ? config.videoUploadCap : 0,
        videosUsed: deps.storage && config.videoUploadCap ? await serverVideosUsed(db, deps.storage, p.ownerId) : 0,
        corsRules: storageCorsRules(config.publicUrl),
      },
      email: {
        own: admin ? describe(emailRow) : emailRow && { provider: emailRow.provider, from: (emailRow.details.from as string | undefined) ?? "" },
        /** The sender in use when it isn't the project's own. */
        server: Boolean(email.instance && config.email),
        working: Boolean(via),
        monthlyCap: await instanceMonthlyCap(db, config, p.ownerId),
        sentThisMonth: emailRow ? 0 : await instanceSentThisMonth(db, p.ownerId),
      },
      stripe: { connected: Boolean(p.stripeWebhookSecret) },
    });
  });

  app.put("/projects/:id/connections/storage", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    const parsed = storageConnectionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const input = parsed.data;
    const problem = addressProblem("S3 endpoint", input.endpoint) ?? addressProblem("Public address", input.publicUrl);
    if (problem) return c.json({ error: problem }, 400);
    const saved = await loadConnection(db, p.id, "storage");
    if (input.secretAccessKey && !input.accessKeyId) return c.json({ error: "Paste the access key ID that goes with the new secret." }, 400);
    const accessKeyId = input.accessKeyId ?? saved?.details.accessKeyId;
    const secretAccessKey = input.secretAccessKey ?? (saved ? await box.open(saved.secret) : null);
    if (!accessKeyId) return c.json({ error: "Paste the access key ID." }, 400);
    if (!secretAccessKey) return c.json({ error: "Paste the secret access key." }, 400);
    if (!allowCheck(c.get("user").id)) return c.json({ error: "Too many checks. Try again in a while." }, 429);

    const cfg = { endpoint: input.endpoint, bucket: input.bucket, region: input.region, accessKeyId, secretAccessKey, publicUrl: input.publicUrl };
    const check = await checkStorage(cfg, config.publicUrl, fetchImpl);
    if (!check.ok) return c.json({ error: "The bucket isn't ready yet. See what to fix below.", steps: check.steps }, 422);
    const { secretAccessKey: _secret, ...details } = cfg;
    await save(p.id, "storage", "s3", details, secretAccessKey, new Date());
    return c.json({ steps: check.steps, own: describe(await loadConnection(db, p.id, "storage")) });
  });

  /** Tries the saved bucket again, e.g. after changing its settings at the provider. */
  app.post("/projects/:id/connections/storage/check", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    const saved = await loadConnection(db, p.id, "storage");
    if (!saved) return c.json({ error: "No storage connected." }, 404);
    const cfg = await storageConfigOf(box, saved);
    if (!cfg) return c.json({ error: "The saved keys can't be read any more. Enter them again." }, 409);
    if (!allowCheck(c.get("user").id)) return c.json({ error: "Too many checks. Try again in a while." }, 429);
    const check = await checkStorage(cfg, config.publicUrl, fetchImpl);
    if (check.ok) await db.update(connection).set({ checkedAt: new Date() }).where(eq(connection.id, saved.id)).run();
    return c.json({ ok: check.ok, steps: check.steps });
  });

  app.put("/projects/:id/connections/email", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    const parsed = emailConnectionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const input = parsed.data;
    const saved = await loadConnection(db, p.id, "email");
    // A new secret, or the saved one when only the address (or region) changes.
    const typed = input.provider === "resend" ? input.apiKey : input.secretAccessKey;
    const same = saved?.provider === input.provider;
    const secret = typed ?? (same ? await box.open(saved.secret) : null);
    if (!secret) return c.json({ error: input.provider === "resend" ? "Paste your Resend API key." : "Paste the secret access key." }, 400);
    let details: Record<string, string> = { from: input.from };
    if (input.provider === "ses") {
      if (input.secretAccessKey && !input.accessKeyId) return c.json({ error: "Paste the access key ID that goes with the new secret." }, 400);
      const accessKeyId = input.accessKeyId ?? (same ? saved.details.accessKeyId : undefined);
      if (!accessKeyId) return c.json({ error: "Paste the access key ID." }, 400);
      details = { from: input.from, region: input.region, accessKeyId };
    }
    await save(p.id, "email", input.provider, details, secret, null);
    return c.json({ own: describe(await loadConnection(db, p.id, "email")) });
  });

  /** A short email to the signed-in admin, through whichever sender the project uses. */
  app.post("/projects/:id/connections/email/test", async (c) => {
    const user = c.get("user");
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const p = a.p;
    if (!allowTest(user.id)) return c.json({ error: "Too many test emails. Try again later." }, 429);
    const via = await emailFor(db, box, config, email, p.id);
    if (!via) return c.json({ error: "No email sender yet." }, 400);
    const msg = connectionTestEmail({ projectName: p.name, address: via.address, own: via.own });
    const result = await via.sender.send({ from: formatFrom(p.name, via.address), to: user.email, ...msg });
    return result.ok ? c.json({ sentTo: user.email }) : c.json({ error: result.error }, 502);
  });

  app.delete("/projects/:id/connections/:kind{storage|email}", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "admin");
    if (a instanceof Response) return a;
    const kind = c.req.param("kind") as ConnectionKind;
    const gone = await db.delete(connection).where(and(eq(connection.projectId, a.p.id), eq(connection.kind, kind))).returning({ id: connection.id }).all();
    return gone.length ? c.body(null, 204) : c.json({ error: "Not connected" }, 404);
  });

  return app;
}
