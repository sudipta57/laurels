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

/** An address and key waiting for the user to allow access (session storage, so it never outlives the browser). */
interface Connecting {
  baseUrl: string;
  apiKey: string;
}

export async function setConnecting(c: Connecting): Promise<void> {
  await chrome.storage.session.set({ connecting: c });
}

export type ConnectResult = { status: "none" } | { status: "connected" } | { status: "failed"; message: string };

/**
 * Finishes a connection started in the popup. Chrome closes the popup when it shows the permission
 * prompt, so the popup saves the address and key first, and this runs from the background when access
 * is granted, and again when the popup next opens.
 */
export async function finishConnecting(): Promise<ConnectResult> {
  const { connecting } = (await chrome.storage.session.get("connecting")) as { connecting?: Connecting };
  if (!connecting) return { status: "none" };
  if (!(await chrome.permissions.contains({ origins: [`${connecting.baseUrl}/*`] }))) return { status: "none" };
  await chrome.storage.session.remove("connecting");
  try {
    const me = await api<{ email: string }>(connecting, "/me");
    await saveSettings({ baseUrl: connecting.baseUrl, apiKey: connecting.apiKey, email: me.email });
    return { status: "connected" };
  } catch (err) {
    const message = err instanceof ApiError && err.status === 401 ? "That key didn't work. Create a new one and try again." : (err as Error).message;
    // Kept so the popup can say what went wrong if the background finished while it was closed.
    await chrome.storage.session.set({ connectError: message, connectAddress: connecting.baseUrl });
    return { status: "failed", message };
  }
}

/** The error (and the address tried) from a connection that failed while the popup was closed, given once. */
export async function takeConnectError(): Promise<{ message: string; baseUrl?: string } | undefined> {
  const r = (await chrome.storage.session.get(["connectError", "connectAddress"])) as { connectError?: string; connectAddress?: string };
  if (!r.connectError) return undefined;
  await chrome.storage.session.remove(["connectError", "connectAddress"]);
  return { message: r.connectError, baseUrl: r.connectAddress };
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
