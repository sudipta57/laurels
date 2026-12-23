/**
 * Small fixed-window limiter kept in memory. Good enough for one Node process;
 * the Cloudflare build will swap this for a shared store.
 */

/** Most keys one limiter remembers; past this the oldest are forgotten, so a flood can't grow it. */
export const MAX_KEYS = 10_000;

export function createRateLimiter(limit: number, windowMs: number, maxKeys = MAX_KEYS) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  let nextSweep = 0;
  return function allow(key: string): boolean {
    const now = Date.now();
    if (!hits.has(key) && hits.size >= maxKeys) {
      // Clearing out expired entries walks the whole map, so at most once a second.
      if (now >= nextSweep) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
        nextSweep = now + 1000;
      }
      // Still full: forget the oldest (a Map keeps insertion order).
      for (const k of hits.keys()) {
        if (hits.size < maxKeys) break;
        hits.delete(k);
      }
    }
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}

/**
 * The visitor's IP from `X-Forwarded-For` when `hops` proxies you run sit in front (TRUST_PROXY).
 * Each proxy adds the address it got the request from at the end, and the visitor can write
 * anything at the start, so the address is counted from the right: one proxy, the last entry.
 */
export function forwardedClientIp(header: string | undefined, hops: number): string | null {
  if (!header || hops < 1) return null;
  const parts = header.split(",").map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  return parts[Math.max(0, parts.length - hops)]!;
}
