/** Pure helpers (no chrome APIs), so they can be unit tested. */

/** "https://laurels.codewithsudipta.com/" → "https://laurels.codewithsudipta.com". Null if it isn't an http(s) address. */
export function normaliseBaseUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.protocol === "http:" && !["localhost", "127.0.0.1"].includes(u.hostname)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export function isPostUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|mobile)\./, "");
    return (host === "x.com" || host === "twitter.com") && /^\/[A-Za-z0-9_]{1,15}\/status\/\d+/.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * Best guess at who wrote the praise, from the tab title.
 * X: `Jane Maker on X: "…" / X`, LinkedIn: `Jane Maker on LinkedIn: …`.
 */
export function guessAuthor(title: string | undefined): string {
  if (!title) return "";
  const m = title.match(/^(?:\(\d+\)\s*)?(.{1,80}?) on (?:X|Twitter|LinkedIn)\s*:/);
  return m?.[1]?.trim() ?? "";
}

export interface Pending {
  text: string;
  url: string;
  title?: string;
}
