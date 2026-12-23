/**
 * Uploaded photos and videos go when the testimonial, project or account showing them is deleted.
 * A testimonial keeps only a file's public address, so the address is turned back into its storage
 * name, and only a name this project's form upload would have made (`<project>/<kind>/<uuid>.<ext>`)
 * is deleted: an imported testimonial pointing at someone else's file can't get it removed.
 */
import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { project, testimonial, upload, type Database } from "@laurels/db";
import { uploadKeyPattern, type UploadKind } from "@laurels/shared";
import { loadConnection, storageConfigOf } from "./connections.ts";
import type { SecretBox } from "./secrets.ts";
import { createS3Storage, type Storage } from "./storage.ts";

export interface MediaDeps {
  box: SecretBox;
  /** The server's own storage, if it has one. */
  server?: Storage;
  fetch?: typeof fetch;
}

type Media = { videoUrl: string | null; authorAvatarUrl: string | null };

/** Deletes the files it was planned with. Never throws: a file that can't be deleted is logged. */
export type Cleanup = () => Promise<void>;
const nothing: Cleanup = async () => {};

/**
 * Works out which stored files these testimonials of one project use, while the project and its
 * storage connection still exist. Call the result after the rows are gone.
 */
export async function planUploadCleanup(db: Database, deps: MediaDeps, projectId: string, rows: Media[]): Promise<Cleanup> {
  const used = rows.flatMap((r) => [
    ...(r.videoUrl ? [{ url: r.videoUrl, kind: "video" as UploadKind }] : []),
    ...(r.authorAvatarUrl ? [{ url: r.authorAvatarUrl, kind: "photo" as UploadKind }] : []),
  ]);
  if (!used.length) return nothing;

  const stores: Storage[] = [];
  const row = await loadConnection(db, projectId, "storage");
  const cfg = row ? await storageConfigOf(deps.box, row) : null;
  if (cfg) stores.push(createS3Storage(cfg, deps.fetch));
  if (deps.server) stores.push(deps.server);

  const work: { store: Storage; key: string }[] = [];
  for (const { url, kind } of used) {
    for (const store of stores) {
      const prefix = store.publicUrl("");
      if (!url.startsWith(prefix)) continue;
      const key = url.slice(prefix.length);
      if (uploadKeyPattern(projectId, kind).test(key)) work.push({ store, key });
      break;
    }
  }
  if (!work.length) return nothing;
  return async () => {
    // A few at a time: a big project can have many photos.
    for (let i = 0; i < work.length; i += 6) {
      await Promise.all(
        work.slice(i, i + 6).map(({ store, key }) =>
          store.delete(key).catch((err: unknown) => console.error("[laurels] couldn't delete an uploaded file", key, err)),
        ),
      );
    }
  };
}

/** The files of every testimonial in a project (for deleting the project). */
export async function planProjectCleanup(db: Database, deps: MediaDeps, projectId: string): Promise<Cleanup> {
  const rows = await db
    .select({ videoUrl: testimonial.videoUrl, authorAvatarUrl: testimonial.authorAvatarUrl })
    .from(testimonial)
    .where(and(eq(testimonial.projectId, projectId), or(isNotNull(testimonial.videoUrl), isNotNull(testimonial.authorAvatarUrl))))
    .all();
  return planUploadCleanup(db, deps, projectId, rows);
}

/** The files of every project someone owns (for deleting their account; joined projects stay). */
export async function planOwnerCleanup(db: Database, deps: MediaDeps, ownerId: string): Promise<Cleanup> {
  const owned = await db.select({ id: project.id }).from(project).where(eq(project.ownerId, ownerId)).all();
  const plans = await Promise.all(owned.map((p) => planProjectCleanup(db, deps, p.id)));
  return async () => {
    for (const run of plans) await run();
  };
}

/** Files uploaded but never sent with a form are deleted after this long. */
export const ORPHAN_UPLOAD_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes uploads that no testimonial took within a day (someone gave up on the form, or
 * someone used the form as free file storage). Runs with the email job; a batch at a time.
 */
export async function cleanOrphanUploads(db: Database, deps: MediaDeps, now = new Date()): Promise<number> {
  const rows = await db
    .select()
    .from(upload)
    .where(and(isNull(upload.usedAt), lt(upload.createdAt, new Date(now.getTime() - ORPHAN_UPLOAD_MS))))
    .limit(200)
    .all();
  if (!rows.length) return 0;
  const own = new Map<string, Storage | null>();
  for (const r of rows) {
    let store: Storage | null | undefined = deps.server ?? null;
    if (r.store === "own") {
      if (!own.has(r.projectId)) {
        const row = await loadConnection(db, r.projectId, "storage");
        const cfg = row ? await storageConfigOf(deps.box, row) : null;
        own.set(r.projectId, cfg ? createS3Storage(cfg, deps.fetch) : null);
      }
      store = own.get(r.projectId);
    }
    // If the project's bucket was disconnected since, its owner manages that file now.
    await store?.delete(r.key).catch((err: unknown) => console.error("[laurels] couldn't delete an unused upload", r.key, err));
  }
  await db.delete(upload).where(inArray(upload.key, rows.map((r) => r.key))).run();
  return rows.length;
}
