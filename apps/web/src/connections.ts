/**
 * A project's own services (see the connection table): its storage bucket for uploads and its email sender,
 * used instead of the server's. Also counts what the server's own storage holds per account.
 */
import { and, count, eq, like, sql } from "drizzle-orm";
import { connection, project, testimonial, webhook, type Database } from "@laurels/db";
import type { Config } from "./config.ts";
import { sesSender, type EmailSender } from "./email.ts";
import type { EmailDeps } from "./sales.ts";
import type { SecretBox } from "./secrets.ts";
import { createS3Storage, type Storage, type StorageConfig } from "./storage.ts";

export type Connection = typeof connection.$inferSelect;
export type ConnectionKind = Connection["kind"];

export async function loadConnection(db: Database, projectId: string, kind: ConnectionKind): Promise<Connection | null> {
  return (await db.select().from(connection).where(and(eq(connection.projectId, projectId), eq(connection.kind, kind))).get()) ?? null;
}

/** A saved storage connection as config, or null if its secret can't be opened (a lost ENCRYPTION_KEY). */
export async function storageConfigOf(box: SecretBox, row: Connection): Promise<StorageConfig | null> {
  const secretAccessKey = await box.open(row.secret);
  const d = row.details;
  if (!secretAccessKey || !d.endpoint || !d.bucket || !d.accessKeyId || !d.publicUrl) return null;
  return { endpoint: d.endpoint, bucket: d.bucket, region: d.region || "auto", accessKeyId: d.accessKeyId, secretAccessKey, publicUrl: d.publicUrl };
}

/** Where a project's uploads go: its own bucket, else the server's storage (if any). */
export async function storageFor(
  db: Database,
  box: SecretBox,
  server: Storage | undefined,
  projectId: string,
  fetchImpl?: typeof fetch,
): Promise<{ storage?: Storage; own: boolean }> {
  const row = await loadConnection(db, projectId, "storage");
  const cfg = row ? await storageConfigOf(box, row) : null;
  if (cfg) return { storage: createS3Storage(cfg, fetchImpl), own: true };
  return { storage: server, own: false };
}

/** Videos in the server's storage across every project someone owns (counted from testimonials). */
export async function serverVideosUsed(db: Database, server: Storage | undefined, ownerId: string): Promise<number> {
  if (!server) return 0;
  const prefix = server.publicUrl("");
  const row = await db
    .select({ n: count() })
    .from(testimonial)
    .innerJoin(project, eq(project.id, testimonial.projectId))
    .where(and(eq(project.ownerId, ownerId), sql`substr(${testimonial.videoUrl}, 1, ${prefix.length}) = ${prefix}`))
    .get();
  return row?.n ?? 0;
}

export interface ProjectEmail {
  sender: EmailSender;
  /** The bare address emails come from. */
  address: string;
  /** The project's own sender (no monthly cap), not the server's. */
  own: boolean;
}

/** "Laurels <hi@x.com>" → "hi@x.com" */
export function addressOf(from: string): string {
  return from.match(/<([^>]+)>/)?.[1]?.trim() ?? from.trim();
}

/** How a project's emails go out: its own sender first, then the server's (null if neither). */
export async function emailFor(db: Database, box: SecretBox, config: Config, deps: EmailDeps, projectId: string): Promise<ProjectEmail | null> {
  const row = await loadConnection(db, projectId, "email");
  const secret = row ? await box.open(row.secret) : null;
  if (row && secret && row.details.from) {
    const d = row.details;
    const sender =
      row.provider === "ses"
        ? (deps.byoSes ?? sesSender)({ region: d.region ?? "", accessKeyId: d.accessKeyId ?? "", secretAccessKey: secret })
        : deps.byo(secret);
    return { sender, address: d.from!, own: true };
  }
  if (deps.instance && config.email) return { sender: deps.instance, address: addressOf(config.email.from), own: false };
  return null;
}

/**
 * Seals values saved with an older key again with the current one (after ENCRYPTION_KEY is added).
 * A few at a time, from the background job. Returns how many it moved.
 */
export async function rekeySecrets(db: Database, box: SecretBox, limit = 50): Promise<number> {
  if (box.current === "v1") return 0;
  let moved = 0;
  const reseal = async (value: string | null) => {
    if (!box.stale(value)) return null;
    const plain = await box.open(value);
    return plain === null ? null : box.seal(plain);
  };
  const projects = await db.select({ id: project.id, v: project.stripeWebhookSecret }).from(project).where(like(project.stripeWebhookSecret, "v1:%")).limit(limit).all();
  for (const r of projects) {
    const v = await reseal(r.v);
    if (v) moved += (await db.update(project).set({ stripeWebhookSecret: v }).where(eq(project.id, r.id)).run(), 1);
  }
  const hooks = await db.select({ id: webhook.id, v: webhook.secret }).from(webhook).where(like(webhook.secret, "v1:%")).limit(limit).all();
  for (const r of hooks) {
    const v = await reseal(r.v);
    if (v) moved += (await db.update(webhook).set({ secret: v }).where(eq(webhook.id, r.id)).run(), 1);
  }
  const conns = await db.select({ id: connection.id, v: connection.secret }).from(connection).where(like(connection.secret, "v1:%")).limit(limit).all();
  for (const r of conns) {
    const v = await reseal(r.v);
    if (v) moved += (await db.update(connection).set({ secret: v }).where(eq(connection.id, r.id)).run(), 1);
  }
  return moved;
}
