import type { WallLayout, WallSettings } from "./schemas.ts";

/** What choosing testimonials for a wall needs to know. Inbox items and database rows both fit. */
export interface SelectableTestimonial {
  id: string;
  favourite: boolean;
  createdAt: string | Date;
  rating: number | null;
  videoUrl: string | null;
  tags?: string[];
  /** null: the project's main form. */
  formId?: string | null;
}

const time = (d: string | Date) => (typeof d === "string" ? Date.parse(d) : d.getTime()) || 0;

/**
 * The testimonials a wall or widget shows, in order.
 *
 * - auto: every approved testimonial that matches the filters, favourites first, then newest.
 *   New testimonials appear on their own.
 * - manual: only the picked ones, in the order they were picked.
 */
export function selectForWall<T extends SelectableTestimonial>(
  items: T[],
  s: Pick<WallSettings, "pick" | "ids" | "onlyFavourites" | "tags" | "forms" | "minRating" | "media" | "limit"> & { layout?: WallLayout },
): T[] {
  let chosen: T[];
  if (s.pick === "manual") {
    const byId = new Map(items.map((t) => [t.id, t]));
    chosen = [...new Set(s.ids)].map((id) => byId.get(id)).filter((t): t is T => !!t);
  } else {
    const tags = new Set(s.tags.map((t) => t.toLowerCase()));
    const forms = new Set(s.forms);
    chosen = items
      .filter((t) => !s.onlyFavourites || t.favourite)
      .filter((t) => !tags.size || (t.tags ?? []).some((tag) => tags.has(tag.toLowerCase())))
      .filter((t) => !forms.size || forms.has(t.formId ?? "main"))
      .filter((t) => !s.minRating || t.rating == null || t.rating >= s.minRating)
      .filter((t) => s.media === "all" || (s.media === "video") === !!t.videoUrl)
      .sort((a, b) => (a.favourite !== b.favourite ? (a.favourite ? -1 : 1) : time(b.createdAt) - time(a.createdAt)));
  }
  // The rating badge and avatar strip count every testimonial, so a limit would only make the numbers wrong.
  const limit = s.layout === "badge" || s.layout === "avatars" ? 0 : s.limit;
  return limit > 0 ? chosen.slice(0, limit) : chosen;
}
