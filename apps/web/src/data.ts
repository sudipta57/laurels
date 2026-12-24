import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { project, testimonial, user, type Database, type Project, type Testimonial } from "@laurels/db";
import {
  ANONYMOUS_NAME,
  projectSettingsSchema,
  ratingSummary,
  type RatingSummary,
  renderWall,
  selectForWall,
  type ProjectSettings,
  type PublicTestimonial,
} from "@laurels/shared";

export function projectSettings(p: Pick<Project, "settings">): ProjectSettings {
  const parsed = projectSettingsSchema.safeParse(p.settings ?? {});
  return parsed.success ? parsed.data : projectSettingsSchema.parse({});
}

export function toPublic(t: Testimonial): PublicTestimonial {
  // Anonymous testimonials keep the words and role but drop anything that identifies the person:
  // their own video shows them, and the link back to the original post names them there.
  return {
    id: t.id,
    authorName: t.anonymous ? ANONYMOUS_NAME : t.authorName,
    authorRole: t.authorRole,
    authorCompany: t.anonymous ? null : t.authorCompany,
    authorAvatarUrl: t.anonymous ? null : t.authorAvatarUrl,
    text: t.text,
    rating: t.rating,
    videoUrl: t.anonymous ? null : t.videoUrl,
    sourceUrl: t.anonymous ? null : t.sourceUrl,
    favourite: t.favourite,
    createdAt: t.createdAt.toISOString(),
    highlights: t.highlights,
    rewarded: t.rewarded,
  };
}

/**
 * The Gravatar address for this email: the hash in it identifies the person, so it's
 * only ever fetched by the server (see gravatarProxyUrl), never put in a page.
 */
export async function gravatarFor(t: Pick<Testimonial, "authorEmail" | "authorAvatarUrl" | "anonymous">): Promise<string | null> {
  const email = t.authorEmail?.trim().toLowerCase();
  if (!email || t.anonymous || t.authorAvatarUrl) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `https://gravatar.com/avatar/${hash}?s=96&d=blank`;
}

/**
 * What walls show instead: Laurels' own address for the picture, which passes the image on
 * without the email's hash. Null when there's no Gravatar to look up.
 */
export function gravatarProxyUrl(publicUrl: string, t: Pick<Testimonial, "id" | "authorEmail" | "authorAvatarUrl" | "anonymous">): string | null {
  if (!t.authorEmail?.trim() || t.anonymous || t.authorAvatarUrl) return null;
  return `${publicUrl}/avatar/${t.id}`;
}

/**
 * A project for its public pages (wall, form, widgets). None when an admin took it down or
 * suspended its owner: those pages then show "not found".
 */
export async function findProjectBySlug(db: Database, slug: string): Promise<Project | undefined> {
  const row = await db
    .select({ p: project })
    .from(project)
    .innerJoin(user, eq(user.id, project.ownerId))
    .where(and(eq(project.slug, slug.toLowerCase()), isNull(project.takenDownAt), isNull(user.suspendedAt)))
    .get();
  return row?.p;
}

export interface LoadWallOptions {
  /** Show the "Made with Laurels" link. */
  badge: boolean;
  /** One of the project's extra widgets, instead of its wall. */
  widget?: string | null;
  /** Inside the embed widget: the toast floats over the page. */
  float?: boolean;
  /** The public wall page, for the rating badge and avatar strip to link to. */
  wallUrl?: string;
  /** What to say when there's nothing to show yet. */
  emptyText?: string;
  /** The server's address, for Gravatar pictures passed on through it. */
  publicUrl?: string;
}

/** The wall (or one widget) as shown publicly. Null when the widget doesn't exist. */
export async function loadWall(db: Database, p: Project, opts: LoadWallOptions) {
  const settings = projectSettings(p);
  const look = opts.widget ? settings.widgets.find((w) => w.id === opts.widget) : settings.wall;
  if (!look) return null;
  const rows = await db
    .select()
    .from(testimonial)
    .where(and(eq(testimonial.projectId, p.id), eq(testimonial.status, "approved"), eq(testimonial.kind, "testimonial")))
    .orderBy(desc(testimonial.createdAt))
    .all();
  const chosen = selectForWall(rows, look);
  const testimonials = await Promise.all(
    chosen.map(async (t) => {
      const pub = toPublic(t);
      // Opt-in: the server fetches the picture from Gravatar, so the email's hash stays out of the page.
      if (look.gravatar && opts.publicUrl) pub.gravatarUrl = gravatarProxyUrl(opts.publicUrl, t);
      return pub;
    }),
  );
  const rendered = renderWall(testimonials, look, { badge: opts.badge, float: opts.float, wallUrl: opts.wallUrl, emptyText: opts.emptyText });
  /** approved: every approved testimonial (for exports); testimonials: the ones this wall shows. */
  return { settings, look, testimonials, approved: () => rows.map(toPublic), ...rendered };
}

/** Testimonial ids are UUIDs; anything else can't match one. */
export const TESTIMONIAL_ID = /^[A-Za-z0-9-]{1,64}$/;

/**
 * One approved testimonial on its own, in the wall's look with the "single" template.
 * Null when it doesn't exist, isn't approved, is private feedback or belongs to another project.
 */
export async function loadTestimonial(db: Database, p: Project, id: string, opts: { badge: boolean; publicUrl?: string }) {
  if (!TESTIMONIAL_ID.test(id)) return null;
  const row = await db
    .select()
    .from(testimonial)
    .where(and(eq(testimonial.id, id), eq(testimonial.projectId, p.id), eq(testimonial.status, "approved"), eq(testimonial.kind, "testimonial")))
    .get();
  if (!row) return null;
  const settings = projectSettings(p);
  const look = { ...settings.wall, layout: "single" as const };
  const pub = toPublic(row);
  if (look.gravatar && opts.publicUrl) pub.gravatarUrl = gravatarProxyUrl(opts.publicUrl, row);
  return { settings, look, testimonial: pub, ...renderWall([pub], look, { badge: opts.badge }) };
}

/**
 * Every star rating people left through the project's forms: approved or not, and
 * private feedback too, so hiding low ratings can't raise the average shown to Google.
 * Imports don't count (Google doesn't allow ratings gathered from other sites).
 */
export async function formRatings(db: Database, projectId: string): Promise<RatingSummary & { rewarded: number }> {
  const rows = await db
    .select({ rating: testimonial.rating, rewarded: testimonial.rewarded })
    .from(testimonial)
    .where(and(eq(testimonial.projectId, projectId), eq(testimonial.source, "form"), isNotNull(testimonial.rating)))
    .all();
  const valid = rows.filter((r) => r.rating !== null && r.rating >= 1 && r.rating <= 5);
  return { ...ratingSummary(valid), rewarded: valid.filter((r) => r.rewarded).length };
}

/** The owner's view of a testimonial (includes private fields). */
export function toInboxItem(t: Testimonial) {
  return {
    ...toPublic(t),
    projectId: t.projectId,
    authorName: t.authorName,
    authorCompany: t.authorCompany,
    authorAvatarUrl: t.authorAvatarUrl,
    videoUrl: t.videoUrl,
    sourceUrl: t.sourceUrl,
    status: t.status,
    tags: t.tags,
    authorEmail: t.authorEmail,
    source: t.source,
    kind: t.kind,
    answers: t.answers,
    anonymous: t.anonymous,
    authorWebsite: t.authorWebsite,
    authorX: t.authorX,
    authorLinkedin: t.authorLinkedin,
    formId: t.formId,
  };
}
