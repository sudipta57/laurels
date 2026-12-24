import { createAdminAccount } from "../admin-account.ts";
import { createNodeDatabase } from "@laurels/db/node";
import { user } from "@laurels/db";
import { eq } from "drizzle-orm";
import { createApp } from "../app.ts";
import { loadConfig } from "../config.ts";
import type { EmailDeps } from "../sales.ts";
import type { Storage } from "../storage.ts";

export const ORIGIN = "http://localhost:3000";

/** A fresh app with an in-memory database, plus helpers for signed-in requests. */
export function makeTestApp(env: Record<string, string> = {}, opts: { storage?: Storage; email?: EmailDeps; webhookFetch?: typeof fetch; importFetch?: typeof fetch; storageFetch?: typeof fetch; gravatarFetch?: typeof fetch } = {}) {
  const db = createNodeDatabase(":memory:");
  const config = loadConfig({ PUBLIC_URL: ORIGIN, BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234", ...env });
  const pending: Promise<unknown>[] = [];
  const { app, runEmailJob } = createApp(db, config, {
    clientIp: () => "127.0.0.1",
    waitUntil: (_c, work) => void pending.push(work),
    storage: opts.storage,
    email: opts.email,
    webhookFetch: opts.webhookFetch,
    importFetch: opts.importFetch,
    storageFetch: opts.storageFetch,
    gravatarFetch: opts.gravatarFetch,
    webhookRetryMs: 0,
  });
  /** Waits for background work (alerts, emails) started by earlier requests. */
  const flush = () => Promise.allSettled(pending.splice(0));

  async function req(path: string, init: { method?: string; json?: unknown; form?: Record<string, string>; cookie?: string; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { Origin: ORIGIN, ...init.headers };
    let body: string | undefined;
    if (init.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(init.json);
    } else if (init.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(init.form).toString();
    }
    if (init.cookie) headers.Cookie = init.cookie;
    return app.request(`${ORIGIN}${path}`, { method: init.method ?? (body ? "POST" : "GET"), headers, body });
  }

  /** Signs up; the address counts as confirmed unless `verified: false`. */
  async function signUp(email = `user${Math.random().toString(36).slice(2)}@example.test`, opts: { verified?: boolean } = {}) {
    const res = await req("/api/auth/sign-up/email", { json: { name: "Test", email, password: "password-123456" } });
    if (!res.ok) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
    if (opts.verified !== false) await db.update(user).set({ emailVerified: true }).where(eq(user.email, email.toLowerCase())).run();
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return cookie;
  }

  /** The server's admin account, made the only way it can be (as pnpm create-admin does), then signed in. */
  async function signUpAdmin(email: string) {
    await createAdminAccount(db, { email, password: "password-123456" });
    const res = await req("/api/auth/sign-in/email", { json: { email, password: "password-123456" } });
    if (!res.ok) throw new Error(`admin sign-in failed: ${res.status} ${await res.text()}`);
    return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  }

  async function createProject(cookie: string, slug = `p-${Math.random().toString(36).slice(2, 8)}`) {
    const res = await req("/api/projects", { json: { name: "Acme", slug }, cookie });
    if (res.status !== 201) throw new Error(`create project failed: ${res.status}`);
    return (await res.json()) as { id: string; slug: string };
  }

  return { app, db, config, req, signUp, signUpAdmin, createProject, flush, runEmailJob };
}

/** In-memory stand-in for S3: "uploads" are recorded with put(). */
export function fakeStorage() {
  const objects = new Map<string, { size: number; contentType: string }>();
  const storage: Storage = {
    presignPut: async (key, contentType, size) => `https://storage.test/${key}?type=${encodeURIComponent(contentType)}&size=${size}`,
    head: async (key) => objects.get(key) ?? null,
    delete: async (key) => void objects.delete(key),
    publicUrl: (key) => `https://media.test/${key}`,
  };
  return { storage, put: (key: string, size: number, contentType: string) => objects.set(key, { size, contentType }), has: (key: string) => objects.has(key) };
}
