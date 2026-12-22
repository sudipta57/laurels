import { z } from "zod";

/** Where a testimonial came from (matches the database's `source` column). */
export const TESTIMONIAL_SOURCES = ["form", "link", "csv", "extension", "email", "mcp", "appstore", "googleplay"] as const;
export type TestimonialSource = (typeof TESTIMONIAL_SOURCES)[number];

/** Star filters: exactly five, four and up, three and up, one or two, or none given. */
export const RATING_FILTERS = ["5", "4up", "3up", "low", "none"] as const;
export type RatingFilter = (typeof RATING_FILTERS)[number];

/**
 * Narrowing the inbox. Every field is optional and they all have to match.
 * The same names work as query parameters on `GET /api/projects/:id/testimonials`.
 */
export const inboxFilterSchema = z.object({
  status: z.enum(["pending", "approved", "hidden"]).optional(),
  /** feedback: private feedback, which never goes on a wall. */
  kind: z.enum(["testimonial", "feedback"]).optional(),
  rating: z.enum(RATING_FILTERS).optional(),
  source: z.enum(TESTIMONIAL_SOURCES).optional(),
  tag: z.string().trim().min(1).max(30).optional(),
  /** "main" for the main form, or one of the project's other forms. */
  form: z.string().regex(/^[a-z0-9]{1,16}$/).optional(),
  /** text: no video; video: has one. */
  media: z.enum(["text", "video"]).optional(),
  /** Words in the text, name, role, company or email. */
  q: z.string().trim().max(200).optional(),
});
export type InboxFilter = z.infer<typeof inboxFilterSchema>;

/** What the inbox filter looks at. */
export interface FilterableTestimonial {
  status: string;
  kind: string;
  rating: number | null;
  source: string;
  tags: string[];
  formId: string | null;
  videoUrl: string | null;
  text: string;
  authorName: string;
  authorRole: string | null;
  authorCompany: string | null;
  authorEmail?: string | null;
}

function matchesRating(rating: number | null, f: RatingFilter): boolean {
  const r = rating ?? 0;
  switch (f) {
    case "5":
      return r === 5;
    case "4up":
      return r >= 4;
    case "3up":
      return r >= 3;
    case "low":
      return r >= 1 && r <= 2;
    case "none":
      return r === 0;
  }
}

export function matchesInboxFilter(t: FilterableTestimonial, f: InboxFilter): boolean {
  if (f.status && t.status !== f.status) return false;
  if (f.kind && t.kind !== f.kind) return false;
  if (f.rating && !matchesRating(t.rating, f.rating)) return false;
  if (f.source && t.source !== f.source) return false;
  if (f.tag) {
    const tag = f.tag.trim().toLowerCase();
    if (!t.tags.some((x) => x.toLowerCase() === tag)) return false;
  }
  if (f.form) {
    // Imports have no form, so "main" means sent through the main form.
    if (f.form === "main" ? t.source !== "form" || t.formId !== null : t.formId !== f.form) return false;
  }
  if (f.media && (f.media === "video") !== !!t.videoUrl) return false;
  const q = f.q?.trim().toLowerCase();
  if (q && ![t.text, t.authorName, t.authorRole, t.authorCompany, t.authorEmail].some((v) => v?.toLowerCase().includes(q))) return false;
  return true;
}

/** Every tag used in the project, most used first (ties alphabetically), for the tag filter. */
export function tagsInUse(items: Pick<FilterableTestimonial, "tags">[]): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const t of items) {
    for (const tag of new Set(t.tags.map((x) => x.trim()).filter(Boolean))) {
      const key = tag.toLowerCase();
      const c = counts.get(key);
      if (c) c.n++;
      else counts.set(key, { name: tag, n: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((c) => c.name);
}

/**
 * The most testimonials one bulk request changes. Cloudflare D1 takes at most 100 values
 * in one query, so this stays well under. The dashboard sends bigger selections in parts.
 */
export const BULK_LIMIT = 50;

export const BULK_ACTIONS = ["approve", "hide", "pending", "favourite", "unfavourite", "addTag", "removeTag", "delete"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

export const bulkActionSchema = z
  .object({
    ids: z
      .array(z.string().regex(/^[A-Za-z0-9-]{1,64}$/, "Unknown testimonial"))
      .min(1, "Select at least one testimonial")
      .max(BULK_LIMIT, `At most ${BULK_LIMIT} at a time`),
    action: z.enum(BULK_ACTIONS),
    /** For addTag and removeTag. */
    tag: z.string().trim().min(1).max(30).optional(),
  })
  .refine((b) => (b.action !== "addTag" && b.action !== "removeTag") || !!b.tag, { message: "Type a tag", path: ["tag"] });
export type BulkActionInput = z.infer<typeof bulkActionSchema>;
