import { createAuthClient } from "better-auth/react";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ProjectSettings, PublicTestimonial, TestimonialStatus } from "@laurels/shared";

// The OAuth plugin carries an AI app's sign-in request through our sign-in page.
export const authClient = createAuthClient({ basePath: "/api/auth", plugins: [oauthProviderClient()] });

/* ---------- API ---------- */

export class ApiError extends Error {
  /** data: the whole error response, for errors that carry more than a message. */
  constructor(public status: number, message: string, public data?: unknown) {
    super(message);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: "same-origin",
  });
  const data = res.status === 204 ? undefined : await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`, data);
  // Something changed: the Get started guide checks its steps again.
  if (init?.method && init.method !== "GET") window.dispatchEvent(new Event(SAVED_EVENT));
  return data as T;
}

/** Sent after every successful change made through api(). */
export const SAVED_EVENT = "laurels:saved";

export interface AppConfig {
  publicUrl: string;
  badge: boolean;
  providers: ("github" | "google")[];
}

export type ProjectRole = "owner" | "admin" | "editor" | "viewer";
const RANK: Record<ProjectRole, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };

/** Whether the signed-in user's role allows at least `need` (the server checks too). */
export function can(p: Pick<Project, "role">, need: ProjectRole): boolean {
  return RANK[p.role] >= RANK[need];
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  /** The signed-in user's role in this project. */
  role: ProjectRole;
  settings: ProjectSettings;
  createdAt: string;
  counts?: { total: number; pending: number };
}

export interface InboxItem extends PublicTestimonial {
  status: TestimonialStatus;
  tags: string[];
  authorEmail: string | null;
  source: string;
  kind: "testimonial" | "feedback";
  answers: { question: string; answer: string }[];
  anonymous: boolean;
  authorWebsite: string | null;
  authorX: string | null;
  authorLinkedin: string | null;
  formId: string | null;
}

/* ---------- Tiny router ---------- */

const listeners = new Set<() => void>();
window.addEventListener("popstate", () => listeners.forEach((l) => l()));

export function navigate(to: string) {
  if (to === window.location.pathname + window.location.search) return;
  window.history.pushState(null, "", to);
  listeners.forEach((l) => l());
  window.scrollTo(0, 0);
}

export function usePath(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => window.location.pathname,
  );
}

/* ---------- Small hooks ---------- */

export function useConfig(): AppConfig | null {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    api<AppConfig>("/config").then(setConfig).catch(() => setConfig({ publicUrl: window.location.origin, badge: true, providers: [] }));
  }, []);
  return config;
}

export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}
