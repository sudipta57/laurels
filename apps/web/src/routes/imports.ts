import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { testimonial, type Database, type NewTestimonial } from "@laurels/db";
import {
  canonicalTweetUrl,
  detectLinkKind,
  importLinkSchema,
  importRowSchema,
  importRowsSchema,
  parseTweetOembed,
  type ImportRow,
  reviewSiteFor,
} from "@laurels/shared";
import { requireProject } from "../access.ts";
import { toInboxItem } from "../data.ts";
import type { ApiEnv } from "./api.ts";

/** Cloudflare D1 allows 100 bound parameters per query, so insert a few rows at a time. */
const CHUNK = 5;

const key = (name: string, text: string) => `${name.trim().toLowerCase()}\u0000${text.trim().toLowerCase()}`;

async function fetchTweet(url: string) {
  const endpoint = `https://publish.x.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(url)}`;
  try {
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
    if (!res.ok) return null;
    return parseTweetOembed((await res.json()) as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function importRoutes(db: Database) {
  const app = new Hono<ApiEnv>();

  /** Rows from a CSV file (parsed in the browser) or another tool's export. */
  app.post("/projects/:id/import/rows", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const p = a.p;
    const parsed = importRowsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);

    const errors: { row: number; error: string }[] = [];
    const rows: ImportRow[] = [];
    parsed.data.rows.forEach((raw, i) => {
      const row = importRowSchema.safeParse(raw);
      if (row.success) rows.push(row.data);
      else errors.push({ row: i + 1, error: row.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
    });
    const done = await insertImportRows(db, p.id, rows, parsed.data.status, parsed.data.source);
    return c.json({ ...done, errors: errors.slice(0, 50), failed: errors.length });
  });

  /** One link: X posts are read automatically, other sites need the text pasted. */
  app.post("/projects/:id/import/link", async (c) => {
    const a = await requireProject(c, db, c.req.param("id"), "editor");
    if (a instanceof Response) return a;
    const p = a.p;
    const parsed = importLinkSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    const input = parsed.data;
    const kind = detectLinkKind(input.url);

    let row: ImportRow;
    let sourceUrl = input.url;
    if (kind === "x" && !input.text) {
      const canonical = canonicalTweetUrl(input.url);
      const tweet = canonical ? await fetchTweet(canonical) : null;
      if (!tweet) {
        return c.json({ error: "We couldn't read that post. Paste its text and the author's name instead.", needsText: true }, 422);
      }
      sourceUrl = canonical!;
      row = {
        authorName: input.authorName ?? tweet.authorName,
        authorRole: input.authorRole ?? (tweet.authorHandle ? `@${tweet.authorHandle}` : undefined),
        authorCompany: input.authorCompany,
        text: tweet.text,
        createdAt: tweet.createdAt ?? undefined,
      };
    } else {
      if (!input.text || !input.authorName) {
        const site = reviewSiteFor(input.url)?.name ?? "this site";
        return c.json({ error: `We can't read ${site} automatically. Paste the text and the author's name.`, needsText: true }, 422);
      }
      row = {
        authorName: input.authorName,
        authorRole: input.authorRole,
        authorCompany: input.authorCompany,
        text: input.text,
        rating: input.rating,
        createdAt: input.date ? new Date(input.date).toISOString() : undefined,
      };
    }

    const dup = await db
      .select({ id: testimonial.id })
      .from(testimonial)
      .where(and(eq(testimonial.projectId, p.id), eq(testimonial.sourceUrl, sourceUrl)))
      .get();
    if (dup) return c.json({ error: "You already imported this link." }, 409);

    const [created] = await db
      .insert(testimonial)
      .values(rowToTestimonial(p.id, { ...row, sourceUrl }, input.status, input.via === "extension" ? "extension" : "link"))
      .returning();
    return c.json(toInboxItem(created!), 201);
  });

  return app;
}

/**
 * Adds rows to a project, skipping any whose name and words are already there
 * (or appear twice in the same batch).
 */
export async function insertImportRows(
  db: Database,
  projectId: string,
  rows: ImportRow[],
  status: "approved" | "pending",
  source: NewTestimonial["source"],
): Promise<{ imported: number; ids: string[]; duplicates: number }> {
  const existing = await db
    .select({ authorName: testimonial.authorName, text: testimonial.text })
    .from(testimonial)
    .where(eq(testimonial.projectId, projectId))
    .all();
  const seen = new Set(existing.map((r) => key(r.authorName, r.text)));
  const toInsert: NewTestimonial[] = [];
  let duplicates = 0;
  for (const row of rows) {
    const k = key(row.authorName, row.text);
    if (seen.has(k)) {
      duplicates++;
      continue;
    }
    seen.add(k);
    toInsert.push(rowToTestimonial(projectId, row, status, source));
  }
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    await db.insert(testimonial).values(toInsert.slice(i, i + CHUNK)).run();
  }
  return { imported: toInsert.length, ids: toInsert.map((t) => t.id), duplicates };
}

function rowToTestimonial(
  projectId: string,
  row: ImportRow,
  status: "approved" | "pending",
  source: NewTestimonial["source"],
): NewTestimonial {
  // Someone who didn't agree to be shown publicly is never shown: hidden, and tagged so the owner can tell why.
  const noConsent = row.consent === false;
  return {
    id: crypto.randomUUID(),
    projectId,
    status: noConsent ? "hidden" : status,
    tags: noConsent ? [...(row.tags ?? []), "no consent"].slice(0, 10) : (row.tags ?? []),
    source,
    authorName: row.authorName,
    authorEmail: row.authorEmail ?? null,
    authorRole: row.authorRole ?? null,
    authorCompany: row.authorCompany ?? null,
    authorAvatarUrl: row.authorAvatarUrl ?? null,
    text: row.text,
    rating: row.rating ?? null,
    videoUrl: row.videoUrl ?? null,
    sourceUrl: row.sourceUrl ?? null,
    ...(row.createdAt ? { createdAt: new Date(row.createdAt) } : {}),
  };
}
