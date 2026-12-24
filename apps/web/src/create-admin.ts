/**
 * Makes this server's admin account, or resets its password. Nobody can sign up as admin on the site.
 *
 *   pnpm create-admin --email you@example.com                                  (Node: DATABASE_PATH or ./data/laurels.db)
 *   pnpm create-admin --email you@example.com --d1 laurels --config wrangler.local.toml   (Cloudflare D1, remote)
 *
 * Asks for the password without showing it. The address must also be in ADMIN_EMAILS.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { ADMIN_PASSWORD_MIN, adminAccountSql } from "./admin-account.ts";

const { values: args } = parseArgs({
  options: { email: { type: "string" }, name: { type: "string" }, d1: { type: "string" }, config: { type: "string" }, local: { type: "boolean" }, db: { type: "string" } },
});
if (!args.email) {
  console.error("Usage: pnpm create-admin --email you@example.com [--d1 <database> --config <wrangler file>] [--db <sqlite file>]");
  process.exit(1);
}

// One reader for both questions; what's typed isn't shown.
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
let prompt = "";
(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
  if (s.startsWith(prompt)) process.stdout.write(prompt);
};
const lines = rl[Symbol.asyncIterator]();
async function askHidden(question: string): Promise<string> {
  prompt = question;
  process.stdout.write(question);
  const next = await lines.next();
  process.stdout.write("\n");
  return next.done ? "" : next.value;
}

const password = await askHidden(`Password for ${args.email} (at least ${ADMIN_PASSWORD_MIN} characters): `);
const again = await askHidden("Type it again: ");
rl.close();
if (again !== password) {
  console.error("The two don't match. Nothing changed.");
  process.exit(1);
}
const statements = await adminAccountSql({ email: args.email, name: args.name, password }).catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});

if (args.d1) {
  // The SQL holds only the password's hash; it's written to a private temporary folder and deleted after.
  const dir = mkdtempSync(join(tmpdir(), "laurels-admin-"));
  const file = join(dir, "admin.sql");
  writeFileSync(file, statements.join(";\n") + ";\n", { mode: 0o600 });
  const wrangler = ["wrangler", "d1", "execute", args.d1, args.local ? "--local" : "--remote", "--file", file, ...(args.config ? ["--config", args.config] : [])];
  const run = spawnSync("npx", wrangler, { stdio: "inherit" });
  rmSync(dir, { recursive: true, force: true });
  if (run.status !== 0) process.exit(run.status ?? 1);
} else {
  const { createNodeDatabase } = await import("@laurels/db/node");
  const { createAdminAccount } = await import("./admin-account.ts");
  const db = createNodeDatabase(args.db ?? process.env.DATABASE_PATH ?? "./data/laurels.db");
  await createAdminAccount(db, { email: args.email, name: args.name, password });
}
console.log(`Done. Sign in at /app/ as ${args.email.toLowerCase()}. Make sure it's in ADMIN_EMAILS.`);
