import { and, eq, isNotNull } from "drizzle-orm";
import { instanceSetting, waitlist, type Database } from "@laurels/db";
import { isAdmin, type Config } from "./config.ts";

/** Who may sign up: everyone, or (before launch) only people invited from the waitlist. */
export type SignupMode = "open" | "waitlist";

/** How long a server keeps the dashboard's settings before reading them again (other servers catch up within this). */
const SETTINGS_TTL_MS = 10_000;

/**
 * Settings changed from the admin dashboard, kept in the database so no redeploy is needed.
 * They override the env vars; until one is saved, the env var counts. `sync()` copies them onto the
 * shared config at most every 10 seconds.
 */
export function createInstanceSettings(db: Database, config: Config) {
  let loadedAt = 0;
  const fromEnv: SignupMode = config.waitlist ? "waitlist" : "open";

  async function sync(force = false) {
    if (!force && Date.now() - loadedAt < SETTINGS_TTL_MS) return;
    loadedAt = Date.now();
    const row = await db.select().from(instanceSetting).where(eq(instanceSetting.key, "signupMode")).get();
    if (row) config.waitlist = JSON.parse(row.value) === "waitlist";
  }

  async function get() {
    const row = await db.select().from(instanceSetting).where(eq(instanceSetting.key, "signupMode")).get();
    return {
      signupMode: (row ? JSON.parse(row.value) : fromEnv) as SignupMode,
      signupModeFrom: row ? ("dashboard" as const) : ("env" as const),
      fromEnv,
    };
  }

  async function setSignupMode(mode: SignupMode, by: string) {
    await db
      .insert(instanceSetting)
      .values({ key: "signupMode", value: JSON.stringify(mode), updatedBy: by })
      .onConflictDoUpdate({ target: instanceSetting.key, set: { value: JSON.stringify(mode), updatedBy: by, updatedAt: new Date() } })
      .run();
    await sync(true);
  }

  return { sync, get, setSignupMode };
}

export type InstanceSettings = ReturnType<typeof createInstanceSettings>;

/** Whether this address was let in from the waitlist. */
export async function isInvited(db: Database, email: string): Promise<boolean> {
  const row = await db
    .select({ id: waitlist.id })
    .from(waitlist)
    .where(and(eq(waitlist.email, email.toLowerCase()), isNotNull(waitlist.invitedAt)))
    .get();
  return Boolean(row);
}

/** Whether someone may make an account or sign in: anyone when open; admins and invited people before launch. */
export async function mayEnter(db: Database, config: Config, email: string | null | undefined): Promise<boolean> {
  if (!config.waitlist) return true;
  if (!email) return false;
  return isAdmin(config, email) || isInvited(db, email);
}

/**
 * Whether a signed-in person may use the app, its API and the AI connector.
 * Before launch, invited people also confirm their address first (when the server can send the link),
 * so an invitation can't be used by someone who merely knows the address.
 */
export async function appAccess(
  db: Database,
  config: Config,
  u: { email: string; emailVerified?: boolean | null },
): Promise<"ok" | "waitlist" | "verify-email"> {
  if (!config.waitlist || isAdmin(config, u.email)) return "ok";
  if (!(await isInvited(db, u.email))) return "waitlist";
  if (config.email && !u.emailVerified) return "verify-email";
  return "ok";
}
