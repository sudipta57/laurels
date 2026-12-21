import type { StorageConfig } from "./storage.ts";

export interface Config {
  publicUrl: string;
  authSecret: string;
  badge: boolean;
  trustedOrigins: string[];
  github?: { clientId: string; clientSecret: string };
  google?: { clientId: string; clientSecret: string };
  /** Photo and video uploads are on only when S3-compatible storage is configured. */
  storage?: StorageConfig;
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
  const pair = (id?: string, secret?: string) => (id && secret ? { clientId: id, clientSecret: secret } : undefined);
  return {
    publicUrl,
    authSecret: authSecret && authSecret !== "change-me" ? authSecret : "dev-only-insecure-secret-change-me-please",
    badge: (env.LAURELS_BADGE ?? "on") !== "off",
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
    github: pair(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    google: pair(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  };
}
