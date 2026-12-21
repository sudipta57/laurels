import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, copy, navigate } from "./lib.ts";

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export function SettingsPage() {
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
          <button className="link small" onClick={() => navigate("/app/")}>← All projects</button>
          <h1>Account</h1>
        </div>
      </div>

      <section className="card stack">
        <h2>API keys</h2>
        <p className="muted small">
          Use a key to connect the Laurels browser extension, or to call the API from your own scripts. A key can read
          and add testimonials in all your projects, so keep it private.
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
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td><code>{k.prefix}…</code></td>
                  <td>{new Date(k.createdAt).toLocaleDateString()}</td>
                  <td>{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "Never"}</td>
                  <td><button className="btn ghost small danger" onClick={() => revoke(k)}>Revoke</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
