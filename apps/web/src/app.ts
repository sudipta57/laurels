import { Hono } from "hono";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import type { Database } from "@laurels/db";
import { createAuth } from "./auth.ts";
import type { Config } from "./config.ts";
import { apiRoutes } from "./routes/api.ts";
import { notFoundPage, publicRoutes, type PublicDeps } from "./routes/public.tsx";
import { salesApiRoutes, salesPublicRoutes } from "./routes/sales.tsx";
import { emailDepsFromConfig, processDueEmails, type EmailDeps } from "./sales.ts";
import { askRoutes } from "./routes/ask.ts";
import { connectionRoutes } from "./routes/connections.ts";
import { addressOf, rekeySecrets } from "./connections.ts";
import { memberApiRoutes } from "./routes/members.ts";
import { mcpRoutes } from "./mcp.ts";
import { aiAppRoutes } from "./routes/aiapps.ts";
import { appStoreImportRoutes } from "./routes/appstore.ts";
import { webhookApiRoutes } from "./routes/webhooks.ts";
import { waitlistRoutes } from "./routes/waitlist.ts";
import { adminRoutes } from "./routes/admin.ts";
import { createInstanceSettings } from "./instance.ts";
import { recordError } from "./errors.ts";
import { HTTPException } from "hono/http-exception";
import { cleanOrphanUploads, planOwnerCleanup, type MediaDeps } from "./media.ts";
import { createSecretBox } from "./secrets.ts";
import { formatFrom } from "./email.ts";
import { createWebhooks } from "./webhooks.ts";
import type { Testimonial } from "@laurels/db";
import type { WebhookEvent } from "@laurels/shared";
import type { Context } from "hono";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

/** Builds the whole app. Runtime-specific bits (database, IP lookup, static files) are passed in. */
export function createApp(
  db: Database,
  config: Config,
  deps: PublicDeps & {
    email?: EmailDeps;
    webhookFetch?: typeof fetch;
    webhookRetryMs?: number;
    fetchClientMetadata?: ClientMetadataResourceFetch;
    /** For importers that call other services (Apple's API); tests pass a fake. */
    importFetch?: typeof fetch;
    /** For calls to projects' own storage buckets; tests pass a fake S3. */
    storageFetch?: typeof fetch;
  },
) {
  const email = deps.email ?? emailDepsFromConfig(config);
  const instance = email.instance;
  const from = config.email?.from;
  const sendAuthEmail = instance && from
    ? async (msg: { to: string; subject: string; html: string; text: string }) => {
        const res = await instance.send({ from: formatFrom("Laurels", addressOf(from)), ...msg });
        if (!res.ok) throw new Error(res.error);
      }
    : undefined;
  const box = createSecretBox(config.authSecret, config.encryptionKey);
  /** For deleting uploaded files along with what shows them. */
  const media: MediaDeps = { box, server: deps.storage, fetch: deps.storageFetch };
  const auth = createAuth(db, config, {
    fetchClientMetadata: deps.fetchClientMetadata,
    sendEmail: sendAuthEmail,
    // Deleting an account deletes the projects it owns, and so their uploaded files.
    beforeDeleteUser: (userId) => planOwnerCleanup(db, media, userId),
  });
  const hooks = createWebhooks(db, box, {
    fetch: deps.webhookFetch,
    allowPrivate: config.webhooksAllowPrivate,
    publicUrl: config.publicUrl,
    retryDelayMs: deps.webhookRetryMs,
  });
  /** Tells the project's webhooks, in the background. */
  const emit = (c: Context, type: WebhookEvent, t: Testimonial | Testimonial[]) => deps.waitUntil(c, hooks.emit(type, t));
  const app = new Hono();
  // Unexpected errors: kept for the admin dashboard's Health tab, and a plain 500 for the caller.
  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error("[laurels]", c.req.method, c.req.path, err);
    deps.waitUntil(c, recordError(db, `${c.req.method} ${c.req.routePath === "*" ? c.req.path : c.req.routePath}`, err));
    return c.req.path.startsWith("/api/") ? c.json({ error: "Something went wrong on our side. Try again in a moment." }, 500) : c.text("Something went wrong on our side.", 500);
  });
  // Settings saved in the admin dashboard (like opening sign-up) apply within seconds, without a redeploy.
  const settings = createInstanceSettings(db, config);
  app.use("*", async (_c, next) => {
    await settings.sync().catch((err: unknown) => console.error("[laurels] reading settings failed", err));
    await next();
  });

  // Embeds must work inside other sites' iframes, so frame-ancestors stays open.
  // YouTube embeds fail without a Referer, so keep the browser's default referrer policy.
  app.use(
    "*",
    secureHeaders({
      xFrameOptions: false,
      crossOriginResourcePolicy: false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: "strict-origin-when-cross-origin",
    }),
  );
  // Blocks cross-site form posts (the collection form posts to its own origin).
  // Stripe webhooks and one-click unsubscribes come from other sites by design.
  const csrfCheck = csrf({ origin: config.trustedOrigins });
  // AI apps call the OAuth endpoints from their own servers (token, registration), with no Origin.
  // Better Auth guards those itself.
  const skipCsrf = (path: string) => path.startsWith("/webhooks/") || path.startsWith("/u/") || path.startsWith("/api/auth/oauth2/");
  app.use("*", (c, next) => (skipCsrf(c.req.path) ? next() : csrfCheck(c, next)));

  app.get("/healthz", (c) => c.text("ok"));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  // OAuth discovery for AI apps: which server to sign in with, and how (RFC 9728, RFC 8414).
  app.use("/.well-known/*", cors({ origin: "*", allowMethods: ["GET", "HEAD", "OPTIONS"] }));
  app.on(["GET", "HEAD"], "/.well-known/*", (c) => auth.handler(c.req.raw));
  // What the dashboard needs before sign-in.
  app.get("/api/config", (c) =>
    c.json({
      publicUrl: config.publicUrl,
      badge: config.badge,
      providers: [config.github && "github", config.google && "google"].filter(Boolean),
      // Whether "Forgot password?" can email a link.
      passwordReset: Boolean(sendAuthEmail),
      // Whether people confirm their address (then needed to join a team or send Ask by email).
      emailVerification: Boolean(sendAuthEmail),
      // Before launch: no sign-up, and the sign-in page points to the waitlist.
      waitlist: config.waitlist,
      // Whether this server has /privacy and /terms pages to link to.
      legal: Boolean(config.operator),
    }),
  );
  app.route("/", waitlistRoutes(db, config, { clientIp: deps.clientIp, waitUntil: deps.waitUntil, sendEmail: sendAuthEmail }));
  app.route("/", publicRoutes(db, config, deps, emit, box));
  app.route("/", salesPublicRoutes(db, box));
  const api = apiRoutes(db, auth, config, [salesApiRoutes(db, config, box, email), webhookApiRoutes(db, config, box, hooks), memberApiRoutes(db, config, Boolean(sendAuthEmail)), askRoutes(db, config, box, email, deps.waitUntil, Boolean(sendAuthEmail)), connectionRoutes(db, config, box, email, { storage: deps.storage, fetch: deps.storageFetch }), aiAppRoutes(db), appStoreImportRoutes(db, { fetch: deps.importFetch }), adminRoutes(db, config, settings, { sendEmail: sendAuthEmail, media, runJob: () => runEmailJob() })], emit, { deps: media, later: deps.waitUntil });
  app.route("/api", api);
  // Your own AI app (Claude, ChatGPT, Cursor…) reads and manages testimonials through the same API.
  app.route("/", mcpRoutes(api, db, config, auth));

  // Anything else: a page for people, JSON for programs.
  app.notFound((c) => (c.req.path.startsWith("/api/") || !c.req.header("accept")?.includes("text/html") ? c.json({ error: "Not found" }, 404) : notFoundPage(c)));

  /** Sends due sale emails (and moves saved keys to ENCRYPTION_KEY). Node runs it on a timer; Workers from a cron trigger. */
  const runEmailJob = async (now?: Date) => {
    const started = Date.now();
    const failed = (what: string) => (err: unknown) => {
      console.error(`[laurels] ${what} failed`, err);
      return recordError(db, `job: ${what}`, err);
    };
    await settings.sync().catch(() => {});
    await rekeySecrets(db, box).catch(failed("re-encrypting saved keys"));
    await cleanOrphanUploads(db, media, now).catch(failed("cleaning unused uploads"));
    try {
      const result = await processDueEmails(db, config, box, email, now);
      await settings.recordJob({ at: new Date(started).toISOString(), ms: Date.now() - started, ok: true, ...result }).catch(() => {});
      return result;
    } catch (err) {
      await failed("sending emails")(err);
      await settings.recordJob({ at: new Date(started).toISOString(), ms: Date.now() - started, ok: false, sent: 0, skipped: 0, failed: 0 }).catch(() => {});
      throw err;
    }
  };

  return { app, auth, runEmailJob };
}
