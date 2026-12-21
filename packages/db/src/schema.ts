import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).notNull().default(now);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(now)
    .$onUpdate(() => new Date());

/* ---------- Better Auth tables ---------- */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ---------- Laurels tables ---------- */

/** A product or brand that collects testimonials. One collection link + one wall. */
export const project = sqliteTable(
  "project",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    /** JSON: ProjectSettings from @laurels/shared */
    settings: text("settings", { mode: "json" }).notNull().default(sql`'{}'`),
    /** Encrypted (see apps/web/src/secrets.ts). Never sent to the browser. */
    stripeWebhookSecret: text("stripe_webhook_secret"),
    resendApiKey: text("resend_api_key"),
    emailFrom: text("email_from"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("project_slug_uq").on(t.slug), index("project_owner_idx").on(t.ownerId)],
);

export const testimonial = sqliteTable(
  "testimonial",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "approved", "hidden"] })
      .notNull()
      .default("pending"),
    favourite: integer("favourite", { mode: "boolean" }).notNull().default(false),
    /** JSON: string[] */
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    authorName: text("author_name").notNull(),
    /** Private: never shown on walls or exports. */
    authorEmail: text("author_email"),
    authorRole: text("author_role"),
    authorCompany: text("author_company"),
    authorAvatarUrl: text("author_avatar_url"),
    text: text("text").notNull(),
    rating: integer("rating"),
    videoUrl: text("video_url"),
    source: text("source", { enum: ["form", "link", "csv", "extension", "email", "mcp"] })
      .notNull()
      .default("form"),
    sourceUrl: text("source_url"),
    /** feedback: private notes (for example from a low rating). Never shown on walls. */
    kind: text("kind", { enum: ["testimonial", "feedback"] })
      .notNull()
      .default("testimonial"),
    /** Answers to the form's extra questions. JSON: { question, answer }[] */
    answers: text("answers", { mode: "json" }).$type<{ question: string; answer: string }[]>().notNull().default(sql`'[]'`),
    /** Shown on walls without the author's name. */
    anonymous: integer("anonymous", { mode: "boolean" }).notNull().default(false),
    authorWebsite: text("author_website"),
    authorX: text("author_x"),
    authorLinkedin: text("author_linkedin"),
    /** The extra form it came from (null: the project's main form). */
    formId: text("form_id"),
    /** Given for a reward (a form's thank-you coupon, or marked by the owner). Shown with a label. */
    rewarded: integer("rewarded", { mode: "boolean" }).notNull().default(false),
    /** Phrases from the text the owner marked to stand out on walls. JSON: string[] */
    highlights: text("highlights", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("testimonial_project_status_idx").on(t.projectId, t.status)],
);

/** Personal API keys (browser extension, scripts). Only a SHA-256 hash of the key is stored. */
export const apiKey = sqliteTable(
  "api_key",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** First characters of the key, shown so people can tell keys apart. */
    prefix: text("prefix").notNull(),
    hash: text("hash").notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("api_key_hash_uq").on(t.hash), index("api_key_user_idx").on(t.userId)],
);

/** "Ask for a testimonial" emails, scheduled from sales and sent by a background job. */
export const scheduledEmail = sqliteTable(
  "scheduled_email",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /** request and reminder come from sales; thanks confirms a testimonial was received. */
    kind: text("kind", { enum: ["request", "reminder", "thanks", "invite"] }).notNull(),
    toEmail: text("to_email").notNull(),
    toName: text("to_name"),
    sendAt: integer("send_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", { enum: ["pending", "sent", "skipped", "failed"] })
      .notNull()
      .default("pending"),
    /** Why it was skipped or failed, shown to the owner. */
    note: text("note"),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    /** True when sent through the server's own sender (counts toward the monthly cap). */
    viaInstance: integer("via_instance", { mode: "boolean" }).notNull().default(false),
    /** The Stripe event that created it, so retried webhooks don't send twice. */
    sourceEventId: text("source_event_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("scheduled_email_due_idx").on(t.status, t.sendAt),
    index("scheduled_email_project_idx").on(t.projectId, t.toEmail),
    uniqueIndex("scheduled_email_event_uq").on(t.projectId, t.sourceEventId, t.kind),
  ],
);

/** People who asked not to get these emails from a project. */
export const emailOptout = sqliteTable(
  "email_optout",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("email_optout_uq").on(t.projectId, t.email)],
);

export type User = typeof user.$inferSelect;
export type ScheduledEmail = typeof scheduledEmail.$inferSelect;
export type ApiKey = typeof apiKey.$inferSelect;
export type Project = typeof project.$inferSelect;
/**
 * Daily numbers for the dashboard: one count per project, day, kind and form or widget.
 * Nothing about the visitor is stored (no IP, cookie or browser details).
 */
export const dailyCount = sqliteTable(
  "daily_count",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /** UTC date, YYYY-MM-DD. */
    day: text("day").notNull(),
    /**
     * form_view: a collection form was opened. form_response: someone sent it (testimonial or private feedback).
     * wall_view: the public wall page was opened. embed_view: the wall or a widget loaded on another site.
     */
    kind: text("kind", { enum: ["form_view", "form_response", "wall_view", "embed_view"] }).notNull(),
    /** A form id ("main" for the main form), a widget id, or "wall". */
    target: text("target").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.day, t.kind, t.target] })],
);

/** Webhooks: Laurels posts signed events to these URLs (Zapier, Make, your own code). */
export const webhook = sqliteTable(
  "webhook",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** JSON: the events it gets, e.g. ["testimonial.created"]. */
    events: text("events", { mode: "json" }).$type<string[]>().notNull(),
    /** The signing secret, encrypted. Shown once, when the webhook is made. */
    secret: text("secret").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    /** How the last delivery went: an HTTP status, "timeout" or "network error". */
    lastStatus: text("last_status"),
    lastAt: integer("last_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("webhook_project_idx").on(t.projectId)],
);
export type Webhook = typeof webhook.$inferSelect;

/**
 * People who help with a project besides its owner. A row starts as an invitation
 * (email and token) and becomes a member when that person accepts.
 */
export const projectMember = sqliteTable(
  "project_member",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /** Set when the invitation is accepted. */
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    /** The invited address, lower case. */
    email: text("email").notNull(),
    /** viewer: reads the inbox and numbers. editor: also manages testimonials, walls and forms. admin: also the team, emails, alerts and webhooks. */
    role: text("role", { enum: ["admin", "editor", "viewer"] }).notNull(),
    /** One-time invitation code; cleared once accepted. */
    inviteToken: text("invite_token"),
    invitedBy: text("invited_by"),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("project_member_email_uq").on(t.projectId, t.email),
    uniqueIndex("project_member_token_uq").on(t.inviteToken),
    index("project_member_user_idx").on(t.userId),
  ],
);
export type ProjectMember = typeof projectMember.$inferSelect;

export type Testimonial = typeof testimonial.$inferSelect;
export type NewTestimonial = typeof testimonial.$inferInsert;
