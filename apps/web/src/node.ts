import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { createNodeDatabase } from "@laurels/db/node";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createS3Storage } from "./storage.ts";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { forwardedClientIp } from "./ratelimit.ts";

const here = dirname(fileURLToPath(import.meta.url));
const firstExisting = (...paths: string[]) => paths.map((p) => resolve(here, p)).find((p) => existsSync(p));

// Built layout (dist/) first, then the source layout used by `pnpm dev`.
const migrationsDir = firstExisting("migrations", "../../../packages/db/migrations");
const dashboardDir = firstExisting("public/app", "../../dashboard/dist");
const widgetFile = firstExisting("public/widget.js", "../../../packages/widget/dist/widget.js");
const assetsDir = firstExisting("public/assets", "../public/assets");

const config = loadConfig(process.env);
const db = createNodeDatabase(process.env.DATABASE_PATH ?? "./data/laurels.db", migrationsDir);
/** How many proxies of yours sit in front (TRUST_PROXY=1 for one, 2 for a CDN plus a proxy…). */
const trustProxy = Math.max(0, Number.parseInt(process.env.TRUST_PROXY ?? "", 10) || 0);

const { app, runEmailJob } = createApp(db, config, {
  storage: config.storage ? createS3Storage(config.storage) : undefined,
  clientIp: (c) => {
    const fwd = forwardedClientIp(c.req.header("x-forwarded-for"), trustProxy);
    if (fwd) return fwd;
    return getConnInfo(c).remote.address ?? "unknown";
  },
  waitUntil: (_c, work) => {
    work.catch((err: unknown) => console.error("[laurels] background task failed", err));
  },
  // AI apps' client metadata documents: public addresses only, no redirects (Better Auth's own fetcher).
  fetchClientMetadata: fetchClientMetadataResource,
});

app.get("/widget.js", (c) => {
  if (!widgetFile) return c.text("// widget not built: run pnpm build", 404);
  c.header("Content-Type", "application/javascript; charset=utf-8");
  c.header("Cache-Control", "public, max-age=300");
  c.header("Access-Control-Allow-Origin", "*");
  return c.body(readFileSync(widgetFile, "utf8"));
});

if (assetsDir) {
  // Embedded widgets load the Laurels fonts from other sites, which browsers allow only with CORS.
  app.use("/assets/fonts/*", async (c, next) => {
    await next();
    c.header("Access-Control-Allow-Origin", "*");
  });
  app.use("/assets/*", serveStatic({ root: assetsDir, rewriteRequestPath: (p) => p.replace(/^\/assets/, "") }));
}

if (dashboardDir) {
  const indexHtml = resolve(dashboardDir, "index.html");
  // Their names change with their content, so browsers can keep them. A missing one gets the page below, which mustn't be kept.
  app.use("/app/assets/*", async (c, next) => {
    await next();
    if (c.res.ok && !c.res.headers.get("Content-Type")?.startsWith("text/html")) c.header("Cache-Control", "public, max-age=31536000, immutable");
  });
  app.use("/app/*", serveStatic({ root: dashboardDir, rewriteRequestPath: (p) => p.replace(/^\/app/, "") }));
  app.get("/app", (c) => c.redirect("/app/"));
  // Single-page app: unknown /app paths load the dashboard.
  app.get("/app/*", (c) => c.html(readFileSync(indexHtml, "utf8")));
} else {
  app.get("/app/*", (c) => c.text("Dashboard not built. In dev, open the Vite server (pnpm dev) instead.", 404));
}

// Sale emails: check for due ones every EMAIL_JOB_INTERVAL seconds (default 5 minutes).
const emailJob = () =>
  runEmailJob()
    .then((r) => (r.sent || r.failed) && console.log(`[laurels] sale emails: ${r.sent} sent, ${r.skipped} skipped, ${r.failed} failed`))
    .catch((err: unknown) => console.error("[laurels] email job failed", err));
const emailEvery = Math.max(10, Number(process.env.EMAIL_JOB_INTERVAL ?? 300) || 300) * 1000;
setTimeout(emailJob, Math.min(10_000, emailEvery));
setInterval(emailJob, emailEvery);

const port = Number(process.env.PORT ?? 3000);
// Cloudflare compresses by itself; here it's up to us. Around the whole app, so every page and file gets it.
const server = new Hono().use(compress()).all("*", (c) => app.fetch(c.req.raw, c.env));
serve({ fetch: server.fetch, port }, () => {
  console.log(`[laurels] ready on ${config.publicUrl} (port ${port})`);
});
