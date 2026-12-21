import { and, desc, eq, isNull } from "drizzle-orm";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, type Database } from "@laurels/db";
import { Hono } from "hono";
import type { ApiEnv } from "./api.ts";

/** Whether the person still lets this AI app in. Checked on every MCP request, so disconnecting works at once. */
export async function hasConsent(db: Database, userId: string, clientId: string): Promise<boolean> {
  const row = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .get();
  return Boolean(row);
}

/** The AI apps someone connected through OAuth, and disconnecting them. */
export function aiAppRoutes(db: Database) {
  const app = new Hono<ApiEnv>();

  app.get("/ai-apps", async (c) => {
    const rows = await db
      .select({ clientId: oauthConsent.clientId, scopes: oauthConsent.scopes, connectedAt: oauthConsent.createdAt, name: oauthClient.name, uri: oauthClient.uri })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(eq(oauthConsent.userId, c.get("user").id))
      .orderBy(desc(oauthConsent.createdAt))
      .all();
    // Names come from the app itself: the dashboard shows them as plain text.
    return c.json(rows.map((r) => ({ clientId: r.clientId, name: r.name || "An AI app", website: r.uri, connectedAt: r.connectedAt?.toISOString() ?? null })));
  });

  /** Disconnects an app: no consent, and every token it holds for this person is revoked. */
  app.delete("/ai-apps/:clientId", async (c) => {
    const userId = c.get("user").id;
    const clientId = c.req.param("clientId");
    const now = new Date();
    await db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))).run();
    await db
      .update(oauthRefreshToken)
      .set({ revoked: now })
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId), isNull(oauthRefreshToken.revoked)))
      .run();
    await db
      .update(oauthAccessToken)
      .set({ revoked: now })
      .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId), isNull(oauthAccessToken.revoked)))
      .run();
    return c.body(null, 204);
  });

  return app;
}
