import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import type { Database } from "@laurels/db";
import { createAuth } from "./auth.ts";
import type { Config } from "./config.ts";
import { apiRoutes } from "./routes/api.ts";
import { publicRoutes, type PublicDeps } from "./routes/public.tsx";
import { salesApiRoutes, salesPublicRoutes } from "./routes/sales.tsx";
import { emailDepsFromConfig, processDueEmails, type EmailDeps } from "./sales.ts";
import { memberApiRoutes } from "./routes/members.ts";
import { mcpRoutes } from "./mcp.ts";
import { webhookApiRoutes } from "./routes/webhooks.ts";
import { createSecretBox } from "./secrets.ts";
import { createWebhooks } from "./webhooks.ts";
import type { Testimonial } from "@laurels/db";
import type { WebhookEvent } from "@laurels/shared";
import type { Context } from "hono";

/** Builds the whole app. Runtime-specific bits (database, IP lookup, static files) are passed in. */
export function createApp(db: Database, config: Config, deps: PublicDeps & { email?: EmailDeps; webhookFetch?: typeof fetch; webhookRetryMs?: number }) {
  const auth = createAuth(db, config);
  const box = createSecretBox(config.authSecret);
  const email = deps.email ?? emailDepsFromConfig(config);
  const hooks = createWebhooks(db, box, {
    fetch: deps.webhookFetch,
    allowPrivate: config.webhooksAllowPrivate,
    publicUrl: config.publicUrl,
    retryDelayMs: deps.webhookRetryMs,
  });
  /** Tells the project's webhooks, in the background. */
  const emit = (c: Context, type: WebhookEvent, t: Testimonial) => deps.waitUntil(c, hooks.emit(type, t));
  const app = new Hono();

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
  app.use("*", (c, next) => (c.req.path.startsWith("/webhooks/") || c.req.path.startsWith("/u/") ? next() : csrfCheck(c, next)));

  app.get("/healthz", (c) => c.text("ok"));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  // What the dashboard needs before sign-in.
  app.get("/api/config", (c) =>
    c.json({
      publicUrl: config.publicUrl,
      badge: config.badge,
      providers: [config.github && "github", config.google && "google"].filter(Boolean),
    }),
  );
  app.route("/", publicRoutes(db, config, deps, emit));
  app.route("/", salesPublicRoutes(db, box));
  const api = apiRoutes(db, auth, config, [salesApiRoutes(db, config, box, email), webhookApiRoutes(db, config, box, hooks), memberApiRoutes(db, config)], emit);
  app.route("/api", api);
  // Your own AI app (Claude, ChatGPT, Cursor…) reads and manages testimonials through the same API.
  app.route("/", mcpRoutes(api, db, config));

  /** Sends due sale emails. Node runs it on a timer; Workers from a cron trigger. */
  const runEmailJob = (now?: Date) => processDueEmails(db, config, box, email, now);

  return { app, auth, runEmailJob };
}
