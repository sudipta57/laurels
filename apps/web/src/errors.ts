import { desc, lt } from "drizzle-orm";
import { errorLog, type Database } from "@laurels/db";

/** How many errors to keep; older ones are dropped as new ones come in. */
export const ERRORS_KEPT = 300;

/**
 * Keeps an unexpected error for the admin dashboard's Health tab (a Worker's own logs can't be
 * read from the app). Never throws: a failure to record must not hide the error itself.
 */
export async function recordError(db: Database, source: string, err: unknown): Promise<void> {
  const e = err instanceof Error ? err : new Error(String(err));
  try {
    await db
      .insert(errorLog)
      .values({ id: crypto.randomUUID(), source: source.slice(0, 200), message: (e.message || e.name).slice(0, 1000), stack: e.stack?.slice(0, 4000) ?? null })
      .run();
    const cutoff = await db.select({ at: errorLog.createdAt }).from(errorLog).orderBy(desc(errorLog.createdAt)).limit(1).offset(ERRORS_KEPT).get();
    if (cutoff) await db.delete(errorLog).where(lt(errorLog.createdAt, cutoff.at)).run();
  } catch (inner) {
    console.error("[laurels] couldn't record an error", inner);
  }
}
