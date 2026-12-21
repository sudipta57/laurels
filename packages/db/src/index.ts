import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema.ts";

export { schema };
export * from "./schema.ts";

/**
 * Any Drizzle SQLite database: better-sqlite3 (Node/Docker, sync) or
 * Cloudflare D1 (async). App code always awaits queries so it works with both.
 */
export type Database = BaseSQLiteDatabase<"sync" | "async", unknown, typeof schema>;
