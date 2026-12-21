import { useEffect, useState } from "react";
import { LogoMark } from "./Logo.tsx";

/** The OAuth request's own parameters, as they appear on the page address. */
const query = () => new URLSearchParams(window.location.search);

/** What each scope lets the app do, in plain words. Unknown scopes are listed as they are. */
const SCOPE_TEXT: Record<string, string> = {
  laurels: "Read and manage testimonials in your projects, as your role in each allows: list, approve, hide, tag and add them, and see your numbers",
  offline_access: "Stay connected until you disconnect it",
  profile: "See your name",
  openid: "Know which Laurels account you are",
  email: "See your email address",
};

/** Same-origin JSON call to the auth server; the session cookie goes with it. */
async function authFetch<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api/auth${path}`, {
    method: init?.method ?? "GET",
    credentials: "same-origin",
    headers: init?.body === undefined ? {} : { "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = (await res.json().catch(() => null)) as (T & { message?: string; error_description?: string }) | null;
  if (!res.ok) throw new Error(data?.error_description ?? data?.message ?? "Something went wrong");
  return data as T;
}

/**
 * /app/oauth/consent: an AI app (Claude, ChatGPT…) asks to use this Laurels account through
 * the MCP server. The app's name and address come from the app itself, so they're shown as
 * plain text and never as a link or image.
 */
export function ConsentPage({ myEmail }: { myEmail: string }) {
  const params = query();
  const [client, setClient] = useState<{ client_name?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clientId = params.get("client_id") ?? "";
  // The main permission first; the sign-in basics after it.
  const order = Object.keys(SCOPE_TEXT);
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  const scopes = (params.get("scope") ?? "").split(/\s+/).filter(Boolean).sort((a, b) => rank(a) - rank(b));
  let backTo = "";
  try {
    backTo = new URL(params.get("redirect_uri") ?? "").host;
  } catch {
    /* no valid address: nothing to show */
  }

  useEffect(() => {
    if (!clientId) return setError("This page needs to be opened from an AI app.");
    authFetch<{ client_name?: string }>(`/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`)
      .then(setClient)
      .catch((e: Error) => setError(e.message));
  }, [clientId]);

  async function answer(accept: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await authFetch<{ url: string }>("/oauth2/consent", { method: "POST", body: { accept, oauth_query: window.location.search.slice(1) } });
      window.location.assign(r.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const name = client?.client_name?.trim() || "An AI app";
  return (
    <div className="auth">
      <div className="auth-card card">
        <div className="auth-logo"><LogoMark size={48} /></div>
        <h1>Connect {name}?</h1>
        <p className="muted">
          <strong className="untrusted">{name}</strong> wants to use your Laurels account ({myEmail}).
        </p>
        {scopes.length > 0 && (
          <div className="stack tight">
            <strong className="small">It will be able to:</strong>
            <ul className="consent-list">
              {scopes.map((s) => (
                <li key={s}>{SCOPE_TEXT[s] ?? s}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="muted small">
          It never sees email addresses and can't delete anything. You can disconnect it any time under Account.
          {backTo && <> After this you'll go back to <strong className="untrusted">{backTo}</strong>.</>} Only allow apps you started connecting yourself.
        </p>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="consent-actions">
          <button className="btn wide" disabled={busy || !client} onClick={() => answer(true)}>{busy ? "Please wait…" : "Allow"}</button>
          <button className="btn secondary wide" disabled={busy} onClick={() => answer(false)}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** True on /app/ when the OAuth server sent someone here to sign in first. */
export function isOAuthSignIn(): boolean {
  const p = query();
  return p.has("client_id") && p.has("response_type") && p.has("sig");
}

/**
 * After signing in with GitHub or Google we come back to the same address: pick the
 * authorization up where it stopped (the server then shows the consent page).
 */
export function continueAuthorization() {
  const p = query();
  for (const key of ["sig", "exp", "ba_iat", "ba_param"]) p.delete(key);
  window.location.replace(`/api/auth/oauth2/authorize?${p}`);
}
