export type LinkKind = "x" | "linkedin" | "producthunt" | "other";

function parse(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

/** Which site a pasted link points to. Returns null for anything that isn't a web link. */
export function detectLinkKind(raw: string): LinkKind | null {
  const u = parse(raw);
  if (!u) return null;
  const host = u.hostname.replace(/^(www|mobile|m)\./, "");
  if (host === "x.com" || host === "twitter.com") return "x";
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return "linkedin";
  if (host === "producthunt.com") return "producthunt";
  return "other";
}

/** A canonical x.com status URL, or null if the link isn't a single post. */
export function canonicalTweetUrl(raw: string): string | null {
  const u = parse(raw);
  if (!u || detectLinkKind(raw) !== "x") return null;
  const m = u.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})/);
  return m ? `https://x.com/${m[1]}/status/${m[2]}` : null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " ", mdash: "—", hellip: "…" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*|#39);/gi, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

export interface TweetData {
  text: string;
  authorName: string;
  authorHandle: string | null;
  createdAt: string | null;
}

/**
 * Reads the public oEmbed response for a post (publish.twitter.com/oembed).
 * The post text is the first <p> of the returned blockquote.
 */
export function parseTweetOembed(data: { html?: unknown; author_name?: unknown; author_url?: unknown }): TweetData | null {
  const html = typeof data.html === "string" ? data.html : "";
  const p = html.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1];
  if (!p) return null;
  const text = decodeEntities(p.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
  if (!text) return null;

  const authorUrl = typeof data.author_url === "string" ? data.author_url : "";
  const handle = authorUrl.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i)?.[1] ?? null;
  const dateText = html.match(/<a[^>]*>([^<]*\d{4})<\/a>\s*<\/blockquote>/i)?.[1];
  const date = dateText ? new Date(dateText) : null;

  return {
    text,
    authorName: typeof data.author_name === "string" && data.author_name ? data.author_name : handle ?? "Unknown",
    authorHandle: handle,
    createdAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
  };
}
