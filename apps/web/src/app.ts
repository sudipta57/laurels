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
import { createSecretBox } from "./secrets.ts";

/** Builds the whole app. Runtime-specific bits (database, IP lookup, static files) are passed in. */
export function createApp(db: Database, config: Config, deps: PublicDeps & { email?: EmailDeps }) {
  const auth = createAuth(db, config);
  const box = createSecretBox(config.authSecret);
  const email = deps.email ?? emailDepsFromConfig(config);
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
  app.route("/", publicRoutes(db, config, deps));
  app.route("/", salesPublicRoutes(db, box));
  app.route("/api", apiRoutes(db, auth, config, salesApiRoutes(db, config, box, email)));

  /** Sends due sale emails. Node runs it on a timer; Workers from a cron trigger. */
  const runEmailJob = (now?: Date) => processDueEmails(db, config, box, email, now);

  return { app, auth, runEmailJob };
}
