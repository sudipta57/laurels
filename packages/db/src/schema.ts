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
  /** Set by an admin: no sign-in, no API, and the account's projects' public pages are off. */
  suspendedAt: integer("suspended_at", { mode: "timestamp_ms" }),
  /** Why, for the admins (never shown to the person). */
  suspendedReason: text("suspended_reason"),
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

/* ---------- OAuth sign-in for AI apps (Better Auth jwt + mcp plugins) ---------- */
// Generated with Better Auth's own Drizzle schema generator (1.7.31), so the adapter reads them as it expects.

export const jwks = sqliteTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  alg: text("alg"),
  crv: text("crv")
});

export const oauthClient = sqliteTable("oauth_client", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecret: text("client_secret"),
  clientDiscoveryId: text("client_discovery_id"),
  disabled: integer("disabled", { mode: "boolean" }).default(false),
  skipConsent: integer("skip_consent", { mode: "boolean" }),
  enableEndSession: integer("enable_end_session", { mode: "boolean" }),
  subjectType: text("subject_type"),
  scopes: text("scopes", { mode: "json" }),
  clientCredentialsScopes: text("client_credentials_scopes", { mode: "json" }).default([]),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  name: text("name"),
  uri: text("uri"),
  icon: text("icon"),
  contacts: text("contacts", { mode: "json" }),
  tos: text("tos"),
  policy: text("policy"),
  softwareId: text("software_id"),
  softwareVersion: text("software_version"),
  softwareStatement: text("software_statement"),
  redirectUris: text("redirect_uris", { mode: "json" }).notNull(),
  postLogoutRedirectUris: text("post_logout_redirect_uris", { mode: "json" }),
  backchannelLogoutUri: text("backchannel_logout_uri"),
  backchannelLogoutSessionRequired: integer("backchannel_logout_session_required", { mode: "boolean" }),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
  applicationType: text("application_type"),
  jwks: text("jwks"),
  jwksUri: text("jwks_uri"),
  grantTypes: text("grant_types", { mode: "json" }),
  responseTypes: text("response_types", { mode: "json" }),
  requirePKCE: integer("require_pkce", { mode: "boolean" }),
  dpopBoundAccessTokens: integer("dpop_bound_access_tokens", { mode: "boolean" }).default(false),
  referenceId: text("reference_id"),
  metadata: text("metadata", { mode: "json" })
}, (table) => [
  index("oauthClient_userId_idx").on(table.userId),
]);

export const oauthResource = sqliteTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes", { mode: "json" }),
  customClaims: text("custom_claims", { mode: "json" }),
  dpopBoundAccessTokensRequired: integer("dpop_bound_access_tokens_required", { mode: "boolean" }).default(false),
  disabled: integer("disabled", { mode: "boolean" }).default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  policyVersion: integer("policy_version").default(1),
  metadata: text("metadata", { mode: "json" })
});

export const oauthClientResource = sqliteTable("oauth_client_resource", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  resourceId: text("resource_id").notNull().references(() => oauthResource.identifier, { onDelete: "cascade" }),
  metadata: text("metadata", { mode: "json" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
}, (table) => [
  uniqueIndex("oauthClientResource_clientId_resourceId_uidx").on(table.clientId, table.resourceId),
  index("oauthClientResource_clientId_idx").on(table.clientId),
  index("oauthClientResource_resourceId_idx").on(table.resourceId),
]);

export const oauthRefreshToken = sqliteTable("oauth_refresh_token", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  authorizationCodeId: text("authorization_code_id"),
  resources: text("resources", { mode: "json" }),
  requestedUserInfoClaims: text("requested_user_info_claims", { mode: "json" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  revoked: integer("revoked", { mode: "timestamp_ms" }),
  rotatedAt: integer("rotated_at", { mode: "timestamp_ms" }),
  rotationReplayResponse: text("rotation_replay_response"),
  rotationReplayExpiresAt: integer("rotation_replay_expires_at", { mode: "timestamp_ms" }),
  authTime: integer("auth_time", { mode: "timestamp_ms" }),
  confirmation: text("confirmation", { mode: "json" }),
  scopes: text("scopes", { mode: "json" }).notNull()
}, (table) => [
  index("oauthRefreshToken_clientId_idx").on(table.clientId),
  index("oauthRefreshToken_sessionId_idx").on(table.sessionId),
  index("oauthRefreshToken_userId_idx").on(table.userId),
  index("oauthRefreshToken_authorizationCodeId_idx").on(table.authorizationCodeId),
]);

export const oauthAccessToken = sqliteTable("oauth_access_token", {
  id: text("id").primaryKey(),
  token: text("token").unique(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  authorizationCodeId: text("authorization_code_id"),
  resources: text("resources", { mode: "json" }),
  requestedUserInfoClaims: text("requested_user_info_claims", { mode: "json" }),
  refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  revoked: integer("revoked", { mode: "timestamp_ms" }),
  confirmation: text("confirmation", { mode: "json" }),
  scopes: text("scopes", { mode: "json" }).notNull()
}, (table) => [
  index("oauthAccessToken_clientId_idx").on(table.clientId),
  index("oauthAccessToken_sessionId_idx").on(table.sessionId),
  index("oauthAccessToken_userId_idx").on(table.userId),
  index("oauthAccessToken_authorizationCodeId_idx").on(table.authorizationCodeId),
  index("oauthAccessToken_refreshId_idx").on(table.refreshId),
]);

export const oauthConsent = sqliteTable("oauth_consent", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().references(() => oauthClient.clientId, { onDelete: "cascade" }),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  resources: text("resources", { mode: "json" }),
  requestedUserInfoClaims: text("requested_user_info_claims", { mode: "json" }),
  scopes: text("scopes", { mode: "json" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
}, (table) => [
  index("oauthConsent_clientId_idx").on(table.clientId),
  index("oauthConsent_userId_idx").on(table.userId),
]);

export const oauthClientAssertion = sqliteTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull()
});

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
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Set by an admin (for abuse): the wall, form, widgets and emails stop; the team still sees the project. */
    takenDownAt: integer("taken_down_at", { mode: "timestamp_ms" }),
    /** Why, shown to the project's team. */
    takenDownReason: text("taken_down_reason"),
  },
  (t) => [uniqueIndex("project_slug_uq").on(t.slug), index("project_owner_idx").on(t.ownerId)],
);

/**
 * A project's own paid service, used instead of the server's: "storage" (an S3-compatible bucket for photo and
 * video uploads) or "email" (Resend or Amazon SES). One of each per project.
 */
export const connection = sqliteTable(
  "connection",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["storage", "email"] }).notNull(),
    provider: text("provider", { enum: ["s3", "resend", "ses"] }).notNull(),
    /** What isn't secret: endpoint, bucket, region, public address, access key id, from address. */
    details: text("details", { mode: "json" }).$type<Record<string, string>>().notNull(),
    /** The one secret (API key or secret access key), encrypted. Never sent to the browser. */
    secret: text("secret").notNull(),
    /** When a check last passed (storage only). */
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("connection_project_kind_uq").on(t.projectId, t.kind)],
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
    source: text("source", { enum: ["form", "link", "csv", "extension", "email", "mcp", "appstore", "googleplay"] })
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
    /**
     * request and reminder come from sales; thanks confirms a testimonial was received;
     * invite asks someone to join the team; ask and ask_reminder are sent from the inbox.
     */
    kind: text("kind", { enum: ["request", "reminder", "thanks", "invite", "ask", "ask_reminder"] }).notNull(),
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
    /** ask and ask_reminder: the words the team wrote and the form the link opens. */
    details: text("details", { mode: "json" }).$type<{ subject: string; message: string; form: string; reminder: boolean }>(),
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
/**
 * Every upload link handed out by a public form. A key can be used by one testimonial only,
 * links per project per day are limited, and files nobody used are deleted after a day.
 */
export const upload = sqliteTable(
  "upload",
  {
    /** The storage name, `<project>/<kind>/<uuid>.<ext>`. */
    key: text("key").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /** Which storage the link pointed at: the project's own bucket or the server's. */
    store: text("store", { enum: ["own", "server"] }).notNull(),
    /** Set when a testimonial takes the file. */
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("upload_project_created_idx").on(t.projectId, t.createdAt), index("upload_unused_idx").on(t.usedAt, t.createdAt)],
);
export type Upload = typeof upload.$inferSelect;


export type Testimonial = typeof testimonial.$inferSelect;
export type NewTestimonial = typeof testimonial.$inferInsert;

/**
 * People waiting for Laurels to open (the landing page's waitlist, while `WAITLIST=on`).
 * Kept apart from accounts: joining makes no account and signs nobody in.
 */
export const waitlist = sqliteTable(
  "waitlist",
  {
    id: text("id").primaryKey(),
    /** Lowercased, one row per address. */
    email: text("email").notNull().unique(),
    name: text("name"),
    /** What they'd use it for, in their words (optional). */
    note: text("note"),
    /** Where they came from: the page's `?ref=` or `utm_source`, if any. */
    source: text("source"),
    /** When the "you're on the list" email went out; null if it was skipped (daily cap, no sender). */
    welcomedAt: integer("welcomed_at", { mode: "timestamp_ms" }),
    /** When an admin let them in (for the admin dashboard, later). */
    invitedAt: integer("invited_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("waitlist_created_idx").on(t.createdAt)],
);

export type WaitlistEntry = typeof waitlist.$inferSelect;

/**
 * Settings the admin dashboard changes without a redeploy. Each overrides the env var of the same
 * meaning; a missing row means "use the env var". Values are JSON.
 */
export const instanceSetting = sqliteTable("instance_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: updatedAt(),
});

/** Everything an admin did from the admin dashboard. Never edited or deleted by the app. */
export const adminAction = sqliteTable(
  "admin_action",
  {
    id: text("id").primaryKey(),
    adminEmail: text("admin_email").notNull(),
    /** What was done, like `waitlist.invite` or `settings.update`. */
    action: text("action").notNull(),
    /** What it was done to, in words: an address, "12 people", a setting's name. */
    target: text("target"),
    /** Anything else worth keeping, as JSON. */
    detail: text("detail"),
    createdAt: createdAt(),
  },
  (t) => [index("admin_action_created_idx").on(t.createdAt)],
);

export type AdminAction = typeof adminAction.$inferSelect;

/**
 * Unexpected errors, so admins can see them in the dashboard (a Worker's logs can't be read from the app).
 * Only the newest few hundred are kept.
 */
export const errorLog = sqliteTable(
  "error_log",
  {
    id: text("id").primaryKey(),
    /** Where: a request like `POST /api/projects`, or a job like `cron`. */
    source: text("source").notNull(),
    message: text("message").notNull(),
    stack: text("stack"),
    createdAt: createdAt(),
  },
  (t) => [index("error_log_created_idx").on(t.createdAt)],
);
