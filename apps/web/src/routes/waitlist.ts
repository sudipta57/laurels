import { Hono, type Context } from "hono";
import { and, count, eq, gte, isNotNull, lte } from "drizzle-orm";
import { waitlist, type Database } from "@laurels/db";
import type { Config } from "../config.ts";
import type { SendAuthEmail } from "../auth.ts";
import { waitlistWelcomeEmail } from "../email.ts";
import { createRateLimiter } from "../ratelimit.ts";

/** Welcome emails a day at most, so a flood of fake sign-ups can't use up the sender's quota. */
export const WAITLIST_EMAILS_PER_DAY = 80;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clip = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * The landing page's waitlist: `POST /waitlist` with an email (and optionally a name, a note and
 * where they came from). Works from the page's script (JSON back) and as a plain form (redirect).
 * Only while `WAITLIST=on`.
 */
export function waitlistRoutes(
  db: Database,
  config: Config,
  deps: { clientIp: (c: Context) => string; waitUntil: (c: Context, work: Promise<unknown>) => void; sendEmail?: SendAuthEmail },
) {
  const app = new Hono();
  const allow = createRateLimiter(5, 10 * 60 * 1000);

  app.post("/waitlist", async (c) => {
    if (!config.waitlist) return c.json({ error: "Not found" }, 404);
    const asForm = !c.req.header("content-type")?.includes("application/json");
    const body = (asForm ? await c.req.parseBody().catch(() => ({})) : await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const done = (position: number | null) =>
      asForm ? c.redirect(`/?joined=${position ?? ""}#waitlist`, 303) : c.json({ ok: true, position });

    // A hidden field people never see: bots fill it in. Answer as if it worked.
    if (clip(body.website, 200)) return done(null);
    const email = clip(body.email, 200)?.toLowerCase();
    if (!email || !EMAIL.test(email)) {
      return asForm ? c.redirect("/?joined=invalid#waitlist", 303) : c.json({ error: "Enter a valid email address." }, 400);
    }
    if (!allow(deps.clientIp(c))) return c.json({ error: "Too many tries. Please wait a few minutes." }, 429);

    const name = clip(body.name, 80);
    const inserted = await db
      .insert(waitlist)
      .values({ id: crypto.randomUUID(), email, name, note: clip(body.note, 500), source: clip(body.source, 60) })
      .onConflictDoNothing()
      .returning()
      .get();
    // Joining twice keeps the first place; the answer is the same either way.
    const row = inserted ?? (await db.select().from(waitlist).where(eq(waitlist.email, email)).get());
    if (!row) return c.json({ error: "Something went wrong. Please try again." }, 500);
    const ahead = await db.select({ n: count() }).from(waitlist).where(lte(waitlist.createdAt, row.createdAt)).get();
    const position = ahead?.n ?? 1;

    if (inserted && deps.sendEmail) deps.waitUntil(c, welcome(inserted.id, email, name, position));
    return done(position);
  });

  async function welcome(id: string, email: string, name: string | null, position: number) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const sent = await db.select({ n: count() }).from(waitlist).where(and(isNotNull(waitlist.welcomedAt), gte(waitlist.welcomedAt, since))).get();
    if ((sent?.n ?? 0) >= WAITLIST_EMAILS_PER_DAY) return;
    try {
      await deps.sendEmail!({ to: email, ...waitlistWelcomeEmail({ name, position, homeUrl: config.publicUrl }) });
      await db.update(waitlist).set({ welcomedAt: new Date() }).where(eq(waitlist.id, id)).run();
    } catch (err) {
      console.error("[laurels] waitlist email failed", err);
    }
  }

  return app;
}
