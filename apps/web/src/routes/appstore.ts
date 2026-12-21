import { Hono } from "hono";
import { importAppStoreSchema, type ImportRow } from "@laurels/shared";
import type { Database as Db } from "@laurels/db";
import { requireProject } from "../access.ts";
import { AppStoreError, fetchAppStoreReviews, parseAppId, reviewToRow } from "../appstore.ts";
import type { ApiEnv } from "./api.ts";
import { insertImportRows } from "./imports.ts";

/** POST /projects/:id/import/appstore: your own app's reviews, through Apple's API. */
export function appStoreImportRoutes(db: Db, opts: { fetch?: typeof fetch } = {}) {
  const app = new Hono<ApiEnv>();

  app.post("/projects/:id/import/appstore", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const parsed = importAppStoreSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const input = parsed.data;
    const appId = parseAppId(input.app);
    if (!appId) return c.json({ error: "Paste your app's App Store link (it has /id and a number in it) or its Apple ID." }, 400);

    let reviews;
    try {
      reviews = await fetchAppStoreReviews(appId, { issuerId: input.issuerId, keyId: input.keyId, privateKey: input.privateKey }, { fetch: opts.fetch });
    } catch (err) {
      if (err instanceof AppStoreError) return c.json({ error: err.message }, 400);
      return c.json({ error: "We couldn't reach Apple. Try again in a minute." }, 502);
    }
    const rows = reviews
      .filter((r) => r.rating >= input.minRating)
      .map((r) => reviewToRow(r, appId))
      .filter((r): r is ImportRow => r !== null);
    const done = await insertImportRows(db, a.p.id, rows, input.status, "appstore");
    // skipped: below the lowest rating asked for, or with no words.
    return c.json({ ...done, found: reviews.length, skipped: reviews.length - rows.length });
  });

  return app;
}
