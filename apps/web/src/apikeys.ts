import { eq } from "drizzle-orm";
import { apiKey, user, type Database, type User } from "@laurels/db";

const PREFIX = "lw_";

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A new random key. The full token is shown once; only its hash is stored. */
export async function createKey(db: Database, userId: string, name: string) {
  const token = PREFIX + base64url(crypto.getRandomValues(new Uint8Array(32)));
  const [row] = await db
    .insert(apiKey)
    .values({ id: crypto.randomUUID(), userId, name, prefix: token.slice(0, 10), hash: await hashKey(token) })
    .returning();
  return { token, key: row! };
}

/** Finds the user for an `Authorization: Bearer lw_…` header, or null. */
export async function userFromBearer(db: Database, header: string | undefined): Promise<User | null> {
  const token = header?.match(/^Bearer\s+(lw_[A-Za-z0-9_-]{20,100})$/)?.[1];
  if (!token) return null;
  const row = await db
    .select({ key: apiKey, user })
    .from(apiKey)
    .innerJoin(user, eq(user.id, apiKey.userId))
    .where(eq(apiKey.hash, await hashKey(token)))
    .get();
  if (!row) return null;
  // Record use at most every 10 minutes to keep writes low.
  if (!row.key.lastUsedAt || Date.now() - row.key.lastUsedAt.getTime() > 10 * 60 * 1000) {
    await db.update(apiKey).set({ lastUsedAt: new Date() }).where(eq(apiKey.id, row.key.id)).run();
  }
  return row.user;
}
