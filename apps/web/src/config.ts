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
}

type Env = Record<string, string | undefined>;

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
    trustedOrigins: [
      publicUrl,
      // The dashboard's Vite dev server.
      ...(publicUrl.startsWith("http://localhost") ? ["http://localhost:5173"] : []),
      ...(env.TRUSTED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    ],
    storage:
      env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY && env.S3_PUBLIC_URL
        ? {
            endpoint: env.S3_ENDPOINT,
            bucket: env.S3_BUCKET,
            region: env.S3_REGION ?? "auto",
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            publicUrl: env.S3_PUBLIC_URL,
          }
        : undefined,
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
