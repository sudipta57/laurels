import type { StorageConfig } from "./storage.ts";

export interface Config {
  publicUrl: string;
  authSecret: string;
  /** Encrypts saved keys (storage, email, Stripe, webhooks). Without it, they're encrypted with the sign-in secret. */
  encryptionKey?: string;
  badge: boolean;
  trustedOrigins: string[];
  github?: { clientId: string; clientSecret: string };
  google?: { clientId: string; clientSecret: string };
  /** Photo and video uploads are on only when S3-compatible storage is configured. */
  storage?: StorageConfig;
  /** The server's own email sender for sale emails (projects can bring their own Resend key). */
  email?:
    | { provider: "resend"; from: string; apiKey: string }
    | { provider: "ses"; from: string; region: string; accessKeyId: string; secretAccessKey: string }
    | { provider: "log"; from: string };
  /** Sale emails per user per month through the server's sender. 0 = no limit. */
  emailMonthlyCap: number;
  /** Videos uploaded to the server's storage, per account (across the projects someone owns). 0 = no limit. */
  videoUploadCap: number;
  /** Let webhooks post to private addresses and plain http (local testing only). */
  webhooksAllowPrivate: boolean;
  /**
   * Before launch: the landing page takes waitlist sign-ups, nobody can make an account, and only
   * `adminEmails` can sign in or use the app, its API and the AI connector.
   */
  waitlist: boolean;
  /** Who answers for this server. Set both settings to turn on the /privacy and /terms pages. */
  operator?: { name: string; email: string; host?: string };
  /** Who runs this server (lowercased): always allowed in, and the admins of the admin dashboard. */
  adminEmails: string[];
}

type Env = Record<string, string | undefined>;

/**
 * An http(s) address from a setting: trimmed, "https://" added when it was left off, no trailing
 * slash. Null when it still isn't a usable address.
 */
export function settingUrl(value: string): string | null {
  const v = value.trim().replace(/^["']|["']$/g, "");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return withScheme.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** The server's own storage, or undefined (uploads off) when it isn't set up or an address is unusable. */
function storageConfig(env: Env): StorageConfig | undefined {
  const t = (k: string) => env[k]?.trim() || undefined;
  const [endpointRaw, bucket, accessKeyId, secretAccessKey, publicRaw] = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_URL"].map(t);
  if (!endpointRaw || !bucket || !accessKeyId || !secretAccessKey || !publicRaw) return undefined;
  const endpoint = settingUrl(endpointRaw);
  const publicUrl = settingUrl(publicRaw);
  for (const [name, ok] of [["S3_ENDPOINT", endpoint], ["S3_PUBLIC_URL", publicUrl]] as const) {
    if (!ok) console.error(`[laurels] ${name} isn't a web address (it should start with https://), so uploads are off.`);
  }
  if (!endpoint || !publicUrl) return undefined;
  return { endpoint, bucket, region: t("S3_REGION") ?? "auto", accessKeyId, secretAccessKey, publicUrl };
}

export function loadConfig(env: Env): Config {
  const publicUrl = (env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const authSecret = env.BETTER_AUTH_SECRET ?? "";
  if (!authSecret || authSecret === "change-me") {
    if (publicUrl.startsWith("http://localhost")) {
      console.warn("[laurels] BETTER_AUTH_SECRET is not set. Using an insecure dev secret.");
    } else {
      throw new Error("BETTER_AUTH_SECRET must be set to a long random string.");
    }
  }
  const encryptionKey = env.ENCRYPTION_KEY?.trim() || undefined;
  const local = publicUrl.startsWith("http://localhost");
  if (encryptionKey && encryptionKey.length < 32) throw new Error("ENCRYPTION_KEY must be at least 32 characters (openssl rand -base64 32).");
  if (encryptionKey && encryptionKey === authSecret) throw new Error("ENCRYPTION_KEY must be different from BETTER_AUTH_SECRET.");
  if (!encryptionKey && !local) {
    console.warn("[laurels] ENCRYPTION_KEY is not set, so saved keys are encrypted with BETTER_AUTH_SECRET. Set its own key: openssl rand -base64 32");
  }
  const pair = (id?: string, secret?: string) => (id && secret ? { clientId: id, clientSecret: secret } : undefined);
  return {
    publicUrl,
    authSecret: authSecret && authSecret !== "change-me" ? authSecret : "dev-only-insecure-secret-change-me-please",
    encryptionKey,
    badge: (env.LAURELS_BADGE ?? "on") !== "off",
    webhooksAllowPrivate: env.WEBHOOKS_ALLOW_PRIVATE === "1",
    waitlist: env.WAITLIST === "on",
    operator: env.OPERATOR_NAME?.trim() && env.CONTACT_EMAIL?.trim() ? { name: env.OPERATOR_NAME.trim(), email: env.CONTACT_EMAIL.trim(), host: env.HOSTING_COMPANY?.trim() || undefined } : undefined,
    adminEmails: (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    trustedOrigins: [
      publicUrl,
      // The dashboard's Vite dev server.
      ...(publicUrl.startsWith("http://localhost") ? ["http://localhost:5173"] : []),
      ...(env.TRUSTED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    ],
    storage: storageConfig(env),
    email: emailConfig(env),
    emailMonthlyCap: Math.max(0, Number(env.EMAIL_MONTHLY_CAP ?? 50) || 0),
    videoUploadCap: Math.max(0, Math.floor(Number(env.VIDEO_UPLOAD_CAP ?? 0) || 0)),
    github: pair(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    google: pair(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  };
}

function emailConfig(env: Env): Config["email"] {
  const from = env.EMAIL_FROM ?? "";
  switch (env.EMAIL_PROVIDER) {
    case "resend":
      return env.RESEND_API_KEY && from ? { provider: "resend", from, apiKey: env.RESEND_API_KEY } : undefined;
    case "ses":
      return env.SES_REGION && env.SES_ACCESS_KEY_ID && env.SES_SECRET_ACCESS_KEY && from
        ? { provider: "ses", from, region: env.SES_REGION, accessKeyId: env.SES_ACCESS_KEY_ID, secretAccessKey: env.SES_SECRET_ACCESS_KEY }
        : undefined;
    case "log":
      return { provider: "log", from: from || "laurels@localhost" };
    default:
      return undefined;
  }
}

/** Whether this address runs the server (from ADMIN_EMAILS): always let in, and sees the admin dashboard. */
export function isAdmin(config: Pick<Config, "adminEmails">, email: string | null | undefined): boolean {
  return !!email && config.adminEmails.includes(email.toLowerCase());
}

/** Said to anyone else while the waitlist is on. */
export const WAITLIST_CLOSED = "Laurels isn't open yet. Join the waitlist on the home page.";

/** Said when someone tries to sign up with an admin's address (the admin account is made with pnpm create-admin). */
export const ADMIN_SIGNUP_REFUSED = "This address can't be used to sign up.";

/** Said to someone whose account an admin suspended. */
export const ACCOUNT_SUSPENDED = "This account is suspended. If you think that's a mistake, reply to any email from Laurels.";

/** Said to someone invited from the waitlist who hasn't confirmed their address yet. */
export const CONFIRM_INVITED = "Confirm your email address to get started: use the link we sent you, or send a new one from the banner.";
