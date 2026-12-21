import type { Pending } from "./page.ts";

export interface Settings {
  baseUrl: string;
  apiKey: string;
  projectId: string;
  email?: string;
}

export async function getSettings(): Promise<Partial<Settings>> {
  return (await chrome.storage.local.get(["baseUrl", "apiKey", "projectId", "email"])) as Partial<Settings>;
}

export async function saveSettings(s: Partial<Settings>): Promise<void> {
  await chrome.storage.local.set(s);
}

export async function clearSettings(): Promise<void> {
  await chrome.storage.local.remove(["baseUrl", "apiKey", "projectId", "email"]);
}

/** The selection waiting to be saved (kept in session storage, cleared on browser restart). */
export async function setPending(p: Pending): Promise<void> {
  await chrome.storage.session.set({ pending: p });
}

export async function getPending(): Promise<Pending | undefined> {
  return ((await chrome.storage.session.get("pending")) as { pending?: Pending }).pending;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public needsText = false,
  ) {
    super(message);
  }
}

export async function api<T>(s: Pick<Settings, "baseUrl" | "apiKey">, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${s.baseUrl}/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${s.apiKey}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, `Can't reach ${s.baseUrl}. Check the address.`);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; needsText?: boolean };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`, Boolean(data.needsText));
  return data as T;
}
