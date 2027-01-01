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
  /** Whether "Forgot password?" can email a link (the server has an email sender). */
  passwordReset: boolean;
  /** Whether people confirm their address (needed to join a team or send Ask by email). */
  emailVerification?: boolean;
  /** Before launch: no sign-up, only the server's admins can sign in. */
  waitlist?: boolean;
  /** Whether the server has /privacy and /terms pages. */
  legal?: boolean;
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
  /** Set when the server's admins took its public pages down. */
  takenDown?: { at: string; reason: string | null } | null;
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
/** Where the dashboard is, to come back to when someone cancels leaving unsaved changes with the browser's back button. */
let here = window.location.pathname + window.location.search;
window.addEventListener("popstate", () => {
  if (!leaveOk()) {
    window.history.pushState(null, "", here);
    return;
  }
  here = window.location.pathname + window.location.search;
  listeners.forEach((l) => l());
});

export function navigate(to: string) {
  if (to === window.location.pathname + window.location.search) return;
  if (!leaveOk()) return;
  window.history.pushState(null, "", to);
  here = to;
  listeners.forEach((l) => l());
  window.scrollTo(0, 0);
}

/* ---------- Unsaved changes ---------- */

/** One token per editor with changes not saved yet. */
const unsaved = new Set<symbol>();

/** True when nothing is unsaved, or the person chose to leave anyway. */
export function leaveOk(): boolean {
  if (unsaved.size === 0) return true;
  if (!window.confirm("You have unsaved changes. Leave without saving them?")) return false;
  unsaved.clear();
  return true;
}

// Closing or reloading the page asks too.
window.addEventListener("beforeunload", (e) => {
  if (unsaved.size) e.preventDefault();
});

/** Marks an editor as having unsaved changes while `dirty` is true. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const token = Symbol("unsaved");
    unsaved.add(token);
    return () => {
      unsaved.delete(token);
    };
  }, [dirty]);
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

/** Names the page in the browser's tab, history and screen readers: "Inbox · Paperplane · Laurels". */
export function useTitle(...parts: (string | null | undefined)[]) {
  const title = [...parts.filter(Boolean), "Laurels"].join(" · ");
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function useConfig(): AppConfig | null {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    api<AppConfig>("/config").then(setConfig).catch(() => setConfig({ publicUrl: window.location.origin, badge: true, providers: [], passwordReset: false }));
  }, []);
  return config;
}

const PHONE = "(max-width: 860px)";
/** True on a phone-sized screen, where the menu moves to the bottom. Follows the window as it's resized. */
export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const m = window.matchMedia(PHONE);
    const update = () => setPhone(m.matches);
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, []);
  return phone;
}

/** A date that reads the same way everywhere, like "22 Dec 2026" (never 12/22 vs 22/12). */
export const formatDate = (when: string | number | Date) => new Date(when).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
/** The same with the time. */
export const formatDateTime = (when: string | number | Date) =>
  new Date(when).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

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

/**
 * Whether the signed-in person runs this server (is in ADMIN_EMAILS). Null until known, so the
 * dashboard doesn't flash the customer pages before switching to the admin panel.
 */
export function useIsAdmin(userId: string | undefined): boolean | null {
  const [admin, setAdmin] = useState<{ id: string; admin: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    api<{ admin?: boolean }>("/me").then(
      (me) => live && setAdmin({ id: userId, admin: Boolean(me.admin) }),
      () => live && setAdmin({ id: userId, admin: false }),
    );
    return () => {
      live = false;
    };
  }, [userId]);
  return admin && admin.id === userId ? admin.admin : null;
}
