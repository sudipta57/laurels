import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CopyField } from "./CopyField.tsx";
import { DeleteAccountCard, ProfileCard } from "./AccountCards.tsx";
import { api, authClient, copy, formatDate, formatDateTime, navigate, useIsPhone, useTitle, type AppConfig } from "./lib.ts";
import { ArrowLeft } from "lucide-react";
import { useSmooth } from "./motion.tsx";

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export function SettingsPage({ config }: { config: AppConfig }) {
  useTitle("Account");
  const [smoothKeys] = useSmooth();
  const [smooth] = useSmooth();
  // Phones have no side menu, so signing out lives here.
  const phone = useIsPhone();
  const [keys, setKeys] = useState<KeyRow[] | null>(null);
  const [name, setName] = useState("Chrome extension");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<KeyRow[]>("/keys").then(setKeys).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await api<KeyRow & { token: string }>("/keys", { method: "POST", body: { name } });
      setNewToken(res.token);
      setCopied(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function revoke(k: KeyRow) {
    if (!window.confirm(`Revoke "${k.name}"? Anything using it stops working right away.`)) return;
    await api(`/keys/${k.id}`, { method: "DELETE" }).catch((e: Error) => setError(e.message));
    load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link small back-link" onClick={() => navigate("/app/")}><ArrowLeft size={15} aria-hidden="true" />All projects</button>
          <h1>Account</h1>
        </div>
        {phone && <button className="btn secondary small" onClick={() => authClient.signOut()}>Sign out</button>}
      </div>

      <div className="stack">
      <ProfileCard />
      <section ref={smooth} className="card stack">
        <h2>API keys</h2>
        <p className="muted small">
          Use a key to connect the Laurels browser extension or your AI app, or to call the API from your own scripts.
          A key can do everything you can in your projects, so keep it private.
        </p>
        {error && <div className="alert">{error}</div>}

        {newToken && (
          <div className="notice stack">
            <strong>Copy your new key now. You won't see it again.</strong>
            <div className="copy-row">
              <input readOnly value={newToken} aria-label="New API key" onFocus={(e) => e.currentTarget.select()} />
              <button className="btn secondary small" onClick={async () => setCopied(await copy(newToken))}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <form className="copy-row" onSubmit={create}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Key name" required />
          <button className="btn">Create key</button>
        </form>

        {keys === null ? (
          <p className="muted">Loading…</p>
        ) : keys.length === 0 ? (
          <p className="muted small">No keys yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Key</th>
                <th>Created</th>
                <th>Last used</th>
                <th />
              </tr>
            </thead>
            <tbody ref={smoothKeys}>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td><code>{k.prefix}…</code></td>
                  <td>{formatDate(k.createdAt)}</td>
                  <td>{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Never"}</td>
                  <td><button className="btn ghost small danger" onClick={() => revoke(k)}>Revoke</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <AiAppsCard publicUrl={config.publicUrl} token={newToken} />
      <DeleteAccountCard />
      </div>
    </>
  );
}

interface ConnectedApp {
  clientId: string;
  name: string;
  connectedAt: string | null;
}

/** How to connect an AI app (Claude, ChatGPT, Cursor…) to the MCP server, and the ones connected. */
function AiAppsCard({ publicUrl, token }: { publicUrl: string; token: string | null }) {
  const [smoothApps] = useSmooth();
  const [smooth] = useSmooth();
  const url = `${publicUrl}/mcp`;
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<ConnectedApp[]>("/ai-apps").then(setApps).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function disconnect(a: ConnectedApp) {
    if (!window.confirm(`Disconnect ${a.name}? It stops working with Laurels right away.`)) return;
    await api(`/ai-apps/${encodeURIComponent(a.clientId)}`, { method: "DELETE" }).catch((e: Error) => setError(e.message));
    load();
  }
  const key = token ?? "YOUR_API_KEY";
  const json = JSON.stringify({ mcpServers: { laurels: { url, headers: { Authorization: `Bearer ${key}` } } } }, null, 2);
  return (
    <section ref={smooth} className="card stack">
      <h2>Use with your AI app</h2>
      <p className="muted small">
        Ask Claude, ChatGPT, Cursor and other AI apps about your testimonials: find quotes for a page or a post, approve
        new ones, add praise from an email, check your numbers. It runs on your AI app's own plan. Email addresses are
        never shared with it, and it can only do what your role allows in each project.
      </p>
      <CopyField label="Server address (MCP)" value={url} />
      <p className="small">
        <strong>Claude and ChatGPT apps:</strong> add a custom connector with this address. They send you here to sign in
        and allow it; no key needed.
      </p>
      <CopyField label="Claude Code" value={`claude mcp add --transport http laurels ${url} --header "Authorization: Bearer ${key}"`} multiline />
      <CopyField label="Cursor, Windsurf and most other apps" value={json} multiline />
      <p className="muted small">
        {token ? "Your new key is filled in above." : "Create a key above and it's filled in here; otherwise replace YOUR_API_KEY with one."} In VS Code,
        use the same address and header in <code>.vscode/mcp.json</code> under <code>servers</code>, with <code>"type": "http"</code>.
      </p>

      <h3>Connected apps</h3>
      {error && <div className="alert">{error}</div>}
      {apps === null ? (
        <p className="muted small">Loading…</p>
      ) : apps.length === 0 ? (
        <p className="muted small">No apps connected by sign-in yet. Apps using an API key show under API keys instead.</p>
      ) : (
        <ul ref={smoothApps} className="team-list">
          {apps.map((a) => (
            <li key={a.clientId}>
              <div>
                <strong className="untrusted">{a.name}</strong>
                {a.connectedAt && <div className="muted small">Connected {formatDate(a.connectedAt)}</div>}
              </div>
              <div className="team-actions">
                <button className="btn ghost small danger" onClick={() => disconnect(a)}>Disconnect</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
