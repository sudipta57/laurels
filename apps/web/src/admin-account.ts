import { sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import type { Database } from "@laurels/db";

/** Admin passwords are at least this long. */
export const ADMIN_PASSWORD_MIN = 12;

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const EMAIL = /^[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+$/;

/**
 * The SQL that makes the admin account, or resets its password if it exists: a confirmed address,
 * a password sign-in, and every old session signed out. Admin addresses can't sign up on the site, so
 * this (run by `pnpm create-admin`) is the only way to make one. Works on SQLite and D1.
 */
export async function adminAccountSql(opts: { email: string; name?: string; password: string; now?: number }): Promise<string[]> {
  const email = opts.email.trim().toLowerCase();
  if (!EMAIL.test(email)) throw new Error("That isn't an email address.");
  if (opts.password.length < ADMIN_PASSWORD_MIN) throw new Error(`Use a password of at least ${ADMIN_PASSWORD_MIN} characters.`);
  const hash = await hashPassword(opts.password);
  const now = opts.now ?? Date.now();
  const id = crypto.randomUUID().replace(/-/g, "");
  const user = `(select id from "user" where email = ${quote(email)})`;
  return [
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values (${quote(id)}, ${quote(opts.name?.trim() || "Admin")}, ${quote(email)}, 1, ${now}, ${now}) on conflict(email) do update set email_verified = 1, suspended_at = null, suspended_reason = null, updated_at = ${now}`,
    `delete from account where provider_id = 'credential' and user_id = ${user}`,
    `insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at) select ${quote(crypto.randomUUID().replace(/-/g, ""))}, u.id, 'credential', u.id, ${quote(hash)}, ${now}, ${now} from "user" u where u.email = ${quote(email)}`,
    `delete from session where user_id = ${user}`,
  ];
}

/** Runs adminAccountSql on a database the server can reach (Node and tests). */
export async function createAdminAccount(db: Database, opts: { email: string; name?: string; password: string }): Promise<void> {
  for (const statement of await adminAccountSql(opts)) await db.run(sql.raw(statement));
}
