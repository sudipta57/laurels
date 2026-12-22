import { and, eq } from "drizzle-orm";
import { project, webhook, type Database, type Project, type Testimonial, type Webhook } from "@laurels/db";
import type { WebhookEvent } from "@laurels/shared";
import { toInboxItem } from "./data.ts";
import { hmacHex, type SecretBox } from "./secrets.ts";

/** A new signing secret: shown to the owner once, stored encrypted. */
export function newWebhookSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `lwhsec_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** IPv4 literals in private, loopback, link-local, shared (CGNAT) or "this network" ranges. */
function privateIPv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/**
 * Why a webhook URL isn't allowed, or null when it is. Only public https addresses, so a
 * hosted account can't make the server call machines on its own network.
 * (A public name that resolves to a private address isn't caught here; Workers can't reach those anyway.)
 */
export function webhookUrlProblem(raw: string, allowPrivate: boolean): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "Enter the full address, starting with https://";
  }
  if (allowPrivate) return u.protocol === "https:" || u.protocol === "http:" ? null : "Use an https:// address";
  if (u.protocol !== "https:") return "Use an https:// address";
  if (u.username || u.password) return "Leave the user name and password out of the address";
  const host = u.hostname.toLowerCase();
  const local = host === "localhost" || /\.(localhost|local|internal|home\.arpa|lan)$/.test(host) || !host.includes(".");
  if (local || host.startsWith("[") || privateIPv4(host)) return "Use a public address: private and local addresses aren't allowed";
  return null;
}

export interface WebhookPayload {
  id: string;
  type: WebhookEvent | "ping";
  createdAt: string;
  project: { id: string; name: string; slug: string; wallUrl: string };
  testimonial: ReturnType<typeof toInboxItem>;
}

/** The headers a receiver checks: Laurels-Signature is "t=<unix seconds>,v1=<HMAC-SHA256 of `${t}.${body}`>". */
export async function signedHeaders(secret: string, body: string, type: string, now = Date.now()): Promise<Record<string, string>> {
  const t = Math.floor(now / 1000);
  return {
    "Content-Type": "application/json",
    "User-Agent": "Laurels-Webhooks/1",
    "Laurels-Event": type,
    "Laurels-Signature": `t=${t},v1=${await hmacHex(secret, `${t}.${body}`)}`,
  };
}

export interface WebhookOptions {
  /** Replaced in tests. */
  fetch?: typeof fetch;
  allowPrivate: boolean;
  publicUrl: string;
  /** Wait before the single retry. */
  retryDelayMs?: number;
}

export function createWebhooks(db: Database, box: SecretBox, opts: WebhookOptions) {
  const doFetch = opts.fetch ?? fetch;
  const retryDelay = opts.retryDelayMs ?? 2000;

  /** One POST. Returns a short status: "200", "timeout", "redirect 302", "network error"… */
  async function post(url: string, body: string, headers: Record<string, string>): Promise<{ ok: boolean; status: string; retry: boolean }> {
    const problem = webhookUrlProblem(url, opts.allowPrivate);
    if (problem) return { ok: false, status: "blocked address", retry: false };
    try {
      const res = await doFetch(url, { method: "POST", body, headers, redirect: "manual", signal: AbortSignal.timeout(10_000) });
      await res.body?.cancel().catch(() => {});
      if (res.status >= 200 && res.status < 300) return { ok: true, status: String(res.status), retry: false };
      if (res.status >= 300 && res.status < 400) return { ok: false, status: `redirect ${res.status}`, retry: false };
      return { ok: false, status: String(res.status), retry: res.status === 429 || res.status >= 500 };
    } catch (err) {
      return { ok: false, status: (err as Error).name === "TimeoutError" ? "timeout" : "network error", retry: true };
    }
  }

  /** Sends one event to one webhook (one retry for passing failures) and records how it went. */
  async function send(hook: Webhook, payload: WebhookPayload): Promise<string> {
    const secret = await box.open(hook.secret);
    if (!secret) return "missing secret";
    const body = JSON.stringify(payload);
    let result = await post(hook.url, body, await signedHeaders(secret, body, payload.type));
    if (!result.ok && result.retry) {
      await new Promise((r) => setTimeout(r, retryDelay));
      result = await post(hook.url, body, await signedHeaders(secret, body, payload.type));
    }
    await db.update(webhook).set({ lastStatus: result.status, lastAt: new Date() }).where(eq(webhook.id, hook.id)).run();
    return result.status;
  }

  async function payloadFor(type: WebhookPayload["type"], t: Testimonial, known?: Project): Promise<WebhookPayload | null> {
    const p = known ?? (await db.select().from(project).where(eq(project.id, t.projectId)).get());
    if (!p) return null;
    return {
      id: `evt_${crypto.randomUUID()}`,
      type,
      createdAt: new Date().toISOString(),
      project: { id: p.id, name: p.name, slug: p.slug, wallUrl: `${opts.publicUrl}/w/${p.slug}` },
      testimonial: toInboxItem(t),
    };
  }

  return {
    send,
    payloadFor,
    /**
     * Tells every webhook of the project that wants this event, once per testimonial.
     * Several testimonials (a bulk approval) go one after another. Never throws.
     */
    async emit(type: WebhookEvent, input: Testimonial | Testimonial[]): Promise<void> {
      const byProject = new Map<string, Testimonial[]>();
      for (const t of Array.isArray(input) ? input : [input]) byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);
      for (const [projectId, list] of byProject) {
        try {
          const hooks = (await db.select().from(webhook).where(and(eq(webhook.projectId, projectId), eq(webhook.enabled, true))).all()).filter((h) =>
            h.events.includes(type),
          );
          if (!hooks.length) continue;
          const p = await db.select().from(project).where(eq(project.id, projectId)).get();
          if (!p) continue;
          for (const t of list) {
            const payload = await payloadFor(type, t, p);
            if (payload) await Promise.all(hooks.map((h) => send(h, payload)));
          }
        } catch (err) {
          console.error("[laurels] webhook failed", err);
        }
      }
    },
  };
}
export type Webhooks = ReturnType<typeof createWebhooks>;
