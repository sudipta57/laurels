/**
 * Cloudflare Workers entry (the hosted version): D1 for the database, Workers
 * Assets for the dashboard and widget, and a cron trigger for sale emails.
 * Same app as the Node build; only the runtime pieces differ.
 */
import { drizzle } from "drizzle-orm/d1";
import { schema, type Database } from "@laurels/db";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createS3Storage } from "./storage.ts";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  [key: string]: unknown;
}

type Built = ReturnType<typeof createApp>;
let built: Built | null = null;

/** Built once per isolate: Better Auth and routing setup are reused across requests. */
function app(env: Env): Built {
  if (built) return built;
  const vars = Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === "string"));
  const config = loadConfig(vars);
  const db = drizzle(env.DB, { schema }) as unknown as Database;
  built = createApp(db, config, {
    clientIp: (c) => c.req.header("cf-connecting-ip") ?? "unknown",
    waitUntil: (c, work) => c.executionCtx.waitUntil(work),
    storage: config.storage ? createS3Storage(config.storage) : undefined,
  });
  // Files that exist are served by Workers Assets before the Worker runs.
  // Dashboard deep links (/app/p/…) aren't files, so serve the dashboard's index.
  built.app.get("/app", (c) => c.redirect("/app/"));
  built.app.get("/app/*", async (c) => {
    const res = await env.ASSETS.fetch(new URL("/app/", c.req.url));
    // Asset responses have read-only headers; copy so middleware can add security headers.
    return new Response(res.body, res);
  });
  return built;
}

/**
 * The app, once sign-in has started up. Workers drops whatever a request started when that request ends,
 * so without this wait a quick first page (like the home page) left sign-in broken on that server until it was recycled.
 */
async function readyApp(env: Env, ctx: ExecutionContext): Promise<Built> {
  const current = app(env);
  // Goes on even if the visitor leaves early.
  ctx.waitUntil(current.auth.$context.catch(() => {}));
  try {
    await current.auth.$context;
  } catch (err) {
    // Start over with the next request instead of failing for good.
    if (built === current) built = null;
    throw err;
  }
  return current;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return (await readyApp(env, ctx)).app.fetch(request, env, ctx);
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      readyApp(env, ctx)
        .then((a) => a.runEmailJob())
        .then((r) => console.log(`sale emails: ${r.sent} sent, ${r.skipped} skipped, ${r.failed} failed`)),
    );
  },
} satisfies ExportedHandler<Env>;
