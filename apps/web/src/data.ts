import { and, desc, eq } from "drizzle-orm";
import { project, testimonial, type Database, type Project, type Testimonial } from "@laurels/db";
import {
  ANONYMOUS_NAME,
  projectSettingsSchema,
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
  // Anonymous testimonials keep the words and role but drop anything that identifies the person.
  return {
    id: t.id,
    authorName: t.anonymous ? ANONYMOUS_NAME : t.authorName,
    authorRole: t.authorRole,
    authorCompany: t.anonymous ? null : t.authorCompany,
    authorAvatarUrl: t.anonymous ? null : t.authorAvatarUrl,
    text: t.text,
    rating: t.rating,
    videoUrl: t.videoUrl,
    sourceUrl: t.sourceUrl,
    favourite: t.favourite,
    createdAt: t.createdAt.toISOString(),
  };
}

export async function findProjectBySlug(db: Database, slug: string): Promise<Project | undefined> {
  return db.select().from(project).where(eq(project.slug, slug.toLowerCase())).get();
}

export async function loadWall(db: Database, p: Project, badge: boolean) {
  const settings = projectSettings(p);
  const rows = await db
    .select()
    .from(testimonial)
    .where(and(eq(testimonial.projectId, p.id), eq(testimonial.status, "approved"), eq(testimonial.kind, "testimonial")))
    .orderBy(desc(testimonial.createdAt))
    .all();
  const testimonials = selectForWall(rows, settings.wall).map(toPublic);
  const rendered = renderWall(testimonials, settings.wall, { badge });
  return { settings, testimonials, ...rendered };
}

export async function findOwnedProject(db: Database, id: string, userId: string): Promise<Project | undefined> {
  return db
    .select()
    .from(project)
    .where(and(eq(project.id, id), eq(project.ownerId, userId)))
    .get();
}

/** The owner's view of a testimonial (includes private fields). */
export function toInboxItem(t: Testimonial) {
  return {
    ...toPublic(t),
    authorName: t.authorName,
    authorCompany: t.authorCompany,
    authorAvatarUrl: t.authorAvatarUrl,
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
