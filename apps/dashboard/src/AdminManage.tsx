import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, formatDate, formatDateTime } from "./lib.ts";
import { useSmooth } from "./motion.tsx";

/** The admin dashboard's after-launch tabs: accounts, projects, the email queue and server health. */

const num = (n: number) => n.toLocaleString();
const PAGE = 50;

/** Waits until typing stops before searching. */
function useDebounced(value: string, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value.trim()), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A paged list from the admin API: reloads when its address changes; "Show more" adds the next page. */
function usePaged<T>(path: string, params: Record<string, string>) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [total, setTotal] = useState(0);
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(params);
  const load = useCallback(
    async (offset = 0) => {
      const q = new URLSearchParams({ ...(JSON.parse(key) as Record<string, string>), limit: String(PAGE), offset: String(offset) });
      for (const [k, v] of [...q]) if (!v) q.delete(k);
      try {
        const r = await api<{ total: number; rows: T[] } & Record<string, unknown>>(`${path}?${q}`);
        setTotal(r.total);
        setExtra(r);
        setRows((old) => (offset ? [...(old ?? []), ...r.rows] : r.rows));
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [path, key],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return { rows, total, extra, error, reload: () => load(), more: () => load(rows?.length ?? 0) };
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} className={value === v ? "active" : ""} aria-pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  return (
    <div className="admin-more">
      <span className="muted small">
        {num(shown)} of {num(total)}
      </span>
      {shown < total && (
        <button className="btn secondary small" onClick={onMore}>
          Show more
        </button>
      )}
    </div>
  );
}

/**
 * A careful action: asks for a reason, or for a name to be typed, inline (no browser pop-up),
 * then runs. Shows what went wrong if it fails.
 */
function Careful({
  label,
  danger,
  children,
  reason,
  typeToConfirm,
  onRun,
}: {
  label: string;
  danger?: boolean;
  children: ReactNode;
  reason?: string;
  typeToConfirm?: string;
  onRun: (input: { reason: string; confirm: string }) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = (!reason || text.trim()) && (!typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase());
  if (!open)
    return (
      <button className={`btn small ${danger ? "danger-solid" : "secondary"}`} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <form
      className={`careful card${danger ? " danger-zone" : ""}`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
          await onRun({ reason: text.trim(), confirm: typed.trim() });
          setOpen(false);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="small">{children}</div>
      {reason && (
        <label className="field">
          <span>{reason}</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoFocus />
        </label>
      )}
      {typeToConfirm && (
        <label className="field">
          <span>
            Type <code>{typeToConfirm}</code> to confirm
          </span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus={!reason} autoComplete="off" spellCheck={false} />
        </label>
      )}
      {error && <div className="alert">{error}</div>}
      <div className="row-buttons">
        <button className={`btn small ${danger ? "danger-solid" : ""}`} disabled={!ready || busy}>
          {busy ? "Working…" : label}
        </button>
        <button type="button" className="btn ghost small" onClick={() => (setOpen(false), setError(null))}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ---------- Accounts ---------- */

interface AccountRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  suspendedAt: string | null;
  suspendedReason: string | null;
  admin: boolean;
  projects: number;
  testimonials: number;
  lastSeen: string | null;
}
interface AccountDetail extends Omit<AccountRow, "projects" | "testimonials"> {
  owned: { id: string; name: string; slug: string; takenDownAt: string | null; testimonials: number }[];
  joined: { id: string; name: string; slug: string; role: string }[];
  signIn: string[];
  activeSessions: number;
  apiKeys: number;
  emailsThisMonth: number;
  emailMonthlyCap: number;
}

export function AccountsTab() {
  const [smooth] = useSmooth();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [status, setStatus] = useState<"" | "suspended" | "unconfirmed">("");
  const [sort, setSort] = useState<"newest" | "oldest" | "active">("newest");
  const list = usePaged<AccountRow>("/admin/accounts", { q: query, status, sort });
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div ref={smooth} className="stack">
      <section className="card stack">
        <div className="admin-filters">
          <input type="search" placeholder="Search email or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search accounts" />
          <Segmented label="Show" value={status} onChange={setStatus} options={[["", "Everyone"], ["suspended", "Suspended"], ["unconfirmed", "Unconfirmed"]]} />
          <Segmented label="Order" value={sort} onChange={setSort} options={[["newest", "Newest"], ["active", "Last seen"], ["oldest", "Oldest"]]} />
        </div>
        {list.error && <div className="alert">{list.error}</div>}
        {!list.rows ? (
          <p className="muted">Loading…</p>
        ) : !list.rows.length ? (
          <p className="muted small">{query || status ? "Nobody matches." : "No accounts yet."}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="table admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="right">Projects</th>
                  <th className="right">Testimonials</th>
                  <th>Joined</th>
                  <th>Last seen</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((a) => (
                  <AccountRowView key={a.id} a={a} open={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} onChanged={list.reload} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.rows && <More shown={list.rows.length} total={list.total} onMore={list.more} />}
      </section>
    </div>
  );
}

function AccountStatus({ a }: { a: Pick<AccountRow, "admin" | "suspendedAt" | "emailVerified"> }) {
  if (a.admin) return <span className="status private">Admin</span>;
  if (a.suspendedAt) return <span className="status pending">Suspended</span>;
  if (!a.emailVerified) return <span className="status hidden">Unconfirmed</span>;
  return <span className="status approved">Active</span>;
}

function AccountRowView({ a, open, onToggle, onChanged }: { a: AccountRow; open: boolean; onToggle: () => void; onChanged: () => void }) {
  return (
    <>
      <tr className={`clickable${open ? " picked" : ""}`} onClick={onToggle}>
        <td>
          <button className="link-button" aria-expanded={open} onClick={(e) => (e.stopPropagation(), onToggle())}>
            {a.email}
          </button>
          <div className="muted small">{a.name}</div>
        </td>
        <td className="right">{num(a.projects)}</td>
        <td className="right">{num(a.testimonials)}</td>
        <td title={formatDateTime(a.createdAt)}>{formatDate(a.createdAt)}</td>
        <td>{a.lastSeen ? <span title={formatDateTime(a.lastSeen)}>{formatDate(a.lastSeen)}</span> : <span className="muted">–</span>}</td>
        <td>
          <AccountStatus a={a} />
        </td>
      </tr>
      {open && (
        <tr className="admin-detail-row">
          <td colSpan={6}>
            <AccountDetailView id={a.id} onChanged={onChanged} />
          </td>
        </tr>
      )}
    </>
  );
}

function AccountDetailView({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [d, setD] = useState<AccountDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => api<AccountDetail>(`/admin/accounts/${id}`).then(setD, (e: Error) => setError(e.message)), [id]);
  useEffect(() => {
    void load();
  }, [load]);
  const act = async (path: string, body: unknown, done: string) => {
    await api(`/admin/accounts/${id}/${path}`, { method: "POST", body });
    setNote(done);
    await load();
    onChanged();
  };
  if (error) return <div className="alert">{error}</div>;
  if (!d) return <p className="muted small">Loading…</p>;
  return (
    <div className="admin-detail stack">
      <dl className="admin-facts">
        <div>
          <dt>Signs in with</dt>
          <dd>{d.signIn.join(", ") || "–"}</dd>
        </div>
        <div>
          <dt>Signed in on</dt>
          <dd>{d.activeSessions === 1 ? "1 device" : `${d.activeSessions} devices`}</dd>
        </div>
        <div>
          <dt>API keys</dt>
          <dd>{d.apiKeys}</dd>
        </div>
        <div>
          <dt>Emails this month</dt>
          <dd>
            {d.emailsThisMonth}
            {d.emailMonthlyCap ? ` of ${d.emailMonthlyCap}` : ""}
          </dd>
        </div>
      </dl>
      {d.suspendedAt && (
        <div className="alert">
          Suspended {formatDateTime(d.suspendedAt)}
          {d.suspendedReason ? `: ${d.suspendedReason}` : ""}
        </div>
      )}
      <div>
        <strong className="small">Owns</strong>
        {d.owned.length ? (
          <ul className="admin-list">
            {d.owned.map((p) => (
              <li key={p.id}>
                {p.name} <span className="muted small">/{p.slug} · {num(p.testimonials)} testimonials</span> {p.takenDownAt && <span className="status pending">Taken down</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">No projects.</p>
        )}
        {d.joined.length > 0 && (
          <>
            <strong className="small">Member of</strong>
            <ul className="admin-list">
              {d.joined.map((p) => (
                <li key={p.id}>
                  {p.name} <span className="muted small">/{p.slug} · {p.role}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {note && <div className="notice" role="status">{note}</div>}
      {d.admin ? (
        <p className="muted small">This is an admin account (in ADMIN_EMAILS). To act on it, take it out of ADMIN_EMAILS first.</p>
      ) : (
        <div className="row-buttons admin-actions">
          {!d.emailVerified && (
            <button className="btn secondary small" onClick={() => act("confirm-email", {}, "Their address is now confirmed.").catch((e: Error) => setError(e.message))}>
              Confirm their email
            </button>
          )}
          {d.activeSessions > 0 && (
            <button className="btn secondary small" onClick={() => act("sign-out", {}, "Signed out everywhere.").catch((e: Error) => setError(e.message))}>
              Sign out everywhere
            </button>
          )}
          {d.suspendedAt ? (
            <button className="btn secondary small" onClick={() => act("unsuspend", {}, "Suspension lifted. They can sign in again.").catch((e: Error) => setError(e.message))}>
              Lift suspension
            </button>
          ) : (
            <Careful label="Suspend" reason="Why? Only admins see this." onRun={({ reason }) => act("suspend", { reason }, "Suspended.")}>
              They're signed out everywhere and can't sign in. Their API keys and AI apps stop working, their projects' walls, forms and widgets show "not found", and
              their emails stop. Nothing is deleted, and you can lift it later.
            </Careful>
          )}
          <Careful
            label="Delete account"
            danger
            typeToConfirm={d.email}
            onRun={async ({ confirm }) => {
              await api(`/admin/accounts/${id}`, { method: "DELETE", body: { confirm } });
              onChanged();
            }}
          >
            Deletes the account, the {d.owned.length === 1 ? "project" : `${d.owned.length} projects`} it owns with all their testimonials and uploaded files, its API keys
            and its team places. This can't be undone.
          </Careful>
        </div>
      )}
    </div>
  );
}

/* ---------- Projects ---------- */

interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  ownerEmail: string;
  ownerSuspended: boolean;
  takenDownAt: string | null;
  takenDownReason: string | null;
  testimonials: number;
  pending: number;
  uploads: number;
  views30d: number;
  wallUrl: string;
}

export function ProjectsTab() {
  const [smooth] = useSmooth();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [status, setStatus] = useState<"" | "down">("");
  const [sort, setSort] = useState<"newest" | "testimonials" | "views">("newest");
  const list = usePaged<ProjectRow>("/admin/projects", { q: query, status, sort });
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const after = (text: string) => {
    setNote(text);
    void list.reload();
  };

  return (
    <div ref={smooth} className="stack">
      <section className="card stack">
        <div className="admin-filters">
          <input type="search" placeholder="Search name, link or owner's email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
          <Segmented label="Show" value={status} onChange={setStatus} options={[["", "All"], ["down", "Taken down"]]} />
          <Segmented label="Order" value={sort} onChange={setSort} options={[["newest", "Newest"], ["testimonials", "Most testimonials"], ["views", "Most viewed"]]} />
        </div>
        {note && <div className="notice" role="status">{note}</div>}
        {list.error && <div className="alert">{list.error}</div>}
        {!list.rows ? (
          <p className="muted">Loading…</p>
        ) : !list.rows.length ? (
          <p className="muted small">{query || status ? "No projects match." : "No projects yet."}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="table admin-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Owner</th>
                  <th className="right">Testimonials</th>
                  <th className="right">Uploads</th>
                  <th className="right">Views, 30 days</th>
                  <th>Made</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((p) => (
                  <ProjectRowView key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onDone={after} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.rows && <More shown={list.rows.length} total={list.total} onMore={list.more} />}
      </section>
    </div>
  );
}

function ProjectRowView({ p, open, onToggle, onDone }: { p: ProjectRow; open: boolean; onToggle: () => void; onDone: (note: string) => void }) {
  return (
    <>
      <tr className={`clickable${open ? " picked" : ""}`} onClick={onToggle}>
        <td>
          <button className="link-button" aria-expanded={open} onClick={(e) => (e.stopPropagation(), onToggle())}>
            {p.name}
          </button>
          <div className="muted small">/{p.slug}</div>
        </td>
        <td>{p.ownerEmail}</td>
        <td className="right">
          {num(p.testimonials)}
          {p.pending > 0 && <div className="muted small">{num(p.pending)} waiting</div>}
        </td>
        <td className="right">{num(p.uploads)}</td>
        <td className="right">{num(p.views30d)}</td>
        <td title={formatDateTime(p.createdAt)}>{formatDate(p.createdAt)}</td>
        <td>
          {p.takenDownAt ? (
            <span className="status pending">Taken down</span>
          ) : p.ownerSuspended ? (
            <span className="status hidden" title="The owner's account is suspended, so its pages are off">Owner suspended</span>
          ) : (
            <span className="status approved">Live</span>
          )}
        </td>
      </tr>
      {open && (
        <tr className="admin-detail-row">
          <td colSpan={7}>
            <div className="admin-detail stack">
              <a className="small" href={p.wallUrl} target="_blank" rel="noreferrer">
                Open its wall
              </a>
              {p.takenDownAt && (
                <div className="alert">
                  Taken down {formatDateTime(p.takenDownAt)}
                  {p.takenDownReason ? `: ${p.takenDownReason}` : ""}
                </div>
              )}
              <div className="row-buttons admin-actions">
                {p.takenDownAt ? (
                  <button className="btn secondary small" onClick={() => api(`/admin/projects/${p.id}/restore`, { method: "POST", body: {} }).then(() => onDone(`${p.name} is back up.`))}>
                    Put back up
                  </button>
                ) : (
                  <Careful
                    label="Take down"
                    reason="Why? The project's team sees this."
                    onRun={async ({ reason }) => {
                      await api(`/admin/projects/${p.id}/take-down`, { method: "POST", body: { reason } });
                      onDone(`${p.name} is taken down.`);
                    }}
                  >
                    Its wall, collection forms and widgets show "not found", and its emails stop. The team still sees the project and its testimonials, with your reason.
                  </Careful>
                )}
                <Careful
                  label="Delete project"
                  danger
                  typeToConfirm={p.slug}
                  onRun={async ({ confirm }) => {
                    await api(`/admin/projects/${p.id}`, { method: "DELETE", body: { confirm } });
                    onDone(`${p.name} is deleted.`);
                  }}
                >
                  Deletes the project with its {num(p.testimonials)} testimonials and {num(p.uploads)} uploaded files. This can't be undone.
                </Careful>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ---------- Emails ---------- */

interface EmailRow {
  id: string;
  kind: string;
  toEmail: string;
  status: "pending" | "sent" | "skipped" | "failed";
  note: string | null;
  sendAt: string;
  sentAt: string | null;
  viaInstance: boolean;
  projectName: string;
  projectSlug: string;
}

const KIND_WORDS: Record<string, string> = {
  request: "Sale: ask",
  reminder: "Sale: reminder",
  thanks: "Thanks",
  invite: "Team invite",
  ask: "Ask",
  ask_reminder: "Ask: reminder",
};
const STATUS_CLASS: Record<EmailRow["status"], string> = { pending: "private", sent: "approved", skipped: "hidden", failed: "pending" };
const STATUS_WORDS: Record<EmailRow["status"], string> = { pending: "Waiting", sent: "Sent", skipped: "Skipped", failed: "Failed" };

export function EmailsTab() {
  const [smooth] = useSmooth();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const [status, setStatus] = useState<"" | EmailRow["status"]>("");
  const [kind, setKind] = useState("");
  const list = usePaged<EmailRow>("/admin/emails", { q: query, status, kind });
  const byStatus = (list.extra.byStatus ?? {}) as Record<string, number>;
  const overdue = Number(list.extra.overdue ?? 0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPicked(new Set()), [query, status, kind]);

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
      setPicked(new Set());
      await list.reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const pickedRows = list.rows?.filter((r) => picked.has(r.id)) ?? [];
  const retryable = pickedRows.filter((r) => r.status === "failed" || r.status === "skipped").map((r) => r.id);
  const cancellable = pickedRows.filter((r) => r.status === "pending").map((r) => r.id);

  return (
    <div ref={smooth} className="stack">
      <div className="tiles">
        {(["pending", "sent", "failed", "skipped"] as const).map((s) => (
          <div key={s} className="tile">
            <span className="tile-label">{STATUS_WORDS[s]}</span>
            <span className="tile-value">{num(byStatus[s] ?? 0)}</span>
            {s === "pending" && overdue > 0 && <span className="tile-hint warn">{num(overdue)} overdue by 30 minutes or more</span>}
          </div>
        ))}
      </div>
      <section className="card stack">
        <div className="admin-filters">
          <input type="search" placeholder="Search recipient or project link" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search emails" />
          <Segmented label="Status" value={status} onChange={setStatus} options={[["", "All"], ["pending", "Waiting"], ["failed", "Failed"], ["skipped", "Skipped"], ["sent", "Sent"]]} />
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
            <option value="">Every kind</option>
            {Object.entries(KIND_WORDS).map(([k, w]) => (
              <option key={k} value={k}>
                {w}
              </option>
            ))}
          </select>
          <button className="btn secondary small" disabled={busy} onClick={() => run(async () => {
            const r = await api<{ sent: number; skipped: number; failed: number }>("/admin/jobs/run", { method: "POST" });
            return `Ran the email job: ${r.sent} sent, ${r.skipped} skipped, ${r.failed} failed.`;
          })}>
            Send due emails now
          </button>
        </div>
        {picked.size > 0 && (
          <div className="admin-bulk">
            <span>{picked.size} picked</span>
            {retryable.length > 0 && (
              <button className="btn small" disabled={busy} onClick={() => run(async () => {
                const r = await api<{ changed: number }>("/admin/emails/retry", { method: "POST", body: { ids: retryable } });
                return `${r.changed} back in the queue. They go out on the next run.`;
              })}>
                Retry {retryable.length}
              </button>
            )}
            {cancellable.length > 0 && (
              <button className="btn ghost small danger" disabled={busy} onClick={() => run(async () => {
                const r = await api<{ changed: number }>("/admin/emails/cancel", { method: "POST", body: { ids: cancellable } });
                return `Cancelled ${r.changed}.`;
              })}>
                Cancel {cancellable.length}
              </button>
            )}
            <button className="btn ghost small" onClick={() => setPicked(new Set())}>
              Clear
            </button>
          </div>
        )}
        {msg && <div className={msg.ok ? "notice" : "alert"} role="status">{msg.text}</div>}
        {list.error && <div className="alert">{list.error}</div>}
        {!list.rows ? (
          <p className="muted">Loading…</p>
        ) : !list.rows.length ? (
          <p className="muted small">No emails here.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="table admin-table">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Pick</span>
                  </th>
                  <th>To</th>
                  <th>Kind</th>
                  <th>Project</th>
                  <th>When</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id} className={picked.has(r.id) ? "picked" : ""}>
                    <td>
                      {r.status !== "sent" && (
                        <label className="tap">
                          <input
                            type="checkbox"
                            checked={picked.has(r.id)}
                            onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}
                            aria-label={`Pick the email to ${r.toEmail}`}
                          />
                        </label>
                      )}
                    </td>
                    <td>{r.toEmail}</td>
                    <td>{KIND_WORDS[r.kind] ?? r.kind}</td>
                    <td>/{r.projectSlug}</td>
                    <td>{formatDateTime(r.sentAt ?? r.sendAt)}</td>
                    <td>
                      <span className={`status ${STATUS_CLASS[r.status]}`}>{STATUS_WORDS[r.status]}</span>
                      {r.note && <div className="muted small admin-note">{r.note}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.rows && <More shown={list.rows.length} total={list.total} onMore={list.more} />}
        <p className="muted small">Sale, Ask and team emails. Sign-in emails (confirmations, password resets) and waitlist emails are sent right away and aren't queued here.</p>
      </section>
    </div>
  );
}

/* ---------- Health ---------- */

interface Health {
  version: string;
  startedAt: string;
  runtime: string;
  now: string;
  lastJob: { at: string; ms: number; ok: boolean; sent: number; skipped: number; failed: number } | null;
  overdueEmails: number;
  errors24h: number;
  database: { bytes: number | null; rows: Record<string, number> };
  uploads: Record<string, number>;
  setup: {
    publicUrl: string;
    email: string | null;
    storage: boolean;
    signIn: string[];
    encryptionKey: boolean;
    badge: boolean;
    emailMonthlyCap: number;
    videoUploadCap: number;
    admins: number;
  };
}
interface ErrorRow {
  id: string;
  source: string;
  message: string;
  stack: string | null;
  createdAt: string;
}

const bytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const ago = (iso: string, now: string) => {
  const m = Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const TABLE_WORDS: Record<string, string> = {
  user: "Accounts",
  project: "Projects",
  testimonial: "Testimonials",
  scheduled_email: "Queued emails",
  upload: "Uploads",
  waitlist: "Waitlist",
  webhook: "Webhooks",
  api_key: "API keys",
  session: "Sign-ins",
  daily_count: "Daily counts",
  error_log: "Errors kept",
  admin_action: "Admin actions",
};

export function HealthTab() {
  const [h, setH] = useState<Health | null>(null);
  const [errors, setErrors] = useState<ErrorRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openErr, setOpenErr] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Health>("/admin/health").then(setH, (e: Error) => setError(e.message));
    api<ErrorRow[]>("/admin/errors").then(setErrors, (e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  if (error) return <div className="alert">{error}</div>;
  if (!h) return <p className="muted">Loading…</p>;
  // The job runs every few minutes; if it hasn't in an hour, something's wrong with the schedule.
  const jobLate = !h.lastJob || new Date(h.now).getTime() - new Date(h.lastJob.at).getTime() > 60 * 60 * 1000;
  const checks: { ok: boolean; text: string }[] = [
    { ok: !jobLate && Boolean(h.lastJob?.ok), text: h.lastJob ? `The email job last ran ${ago(h.lastJob.at, h.now)}${h.lastJob.ok ? `, in ${h.lastJob.ms} ms` : ", and failed"}.` : "The email job hasn't run since this was added." },
    { ok: h.overdueEmails === 0, text: h.overdueEmails ? `${h.overdueEmails} emails are 30 minutes or more overdue.` : "No emails are overdue." },
    { ok: h.errors24h === 0, text: h.errors24h ? `${h.errors24h} unexpected errors in the last day.` : "No unexpected errors in the last day." },
    { ok: Boolean(h.setup.email), text: h.setup.email ? `Email is sent with ${h.setup.email === "log" ? "the log (nothing really goes out)" : h.setup.email}.` : "No email sender: no confirmations, resets or sale emails." },
    { ok: h.setup.storage, text: h.setup.storage ? "Photo and video uploads are on." : "No storage: photo and video uploads are off." },
    { ok: h.setup.encryptionKey, text: h.setup.encryptionKey ? "Saved keys are encrypted with ENCRYPTION_KEY." : "No ENCRYPTION_KEY: saved keys are encrypted with the sign-in secret." },
  ];

  return (
    <div className="stack">
      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Version</span>
          <span className="tile-value">{h.version}</span>
          <span className="tile-hint">{h.runtime}</span>
        </div>
        <div className="tile">
          <span className="tile-label">Database</span>
          <span className="tile-value">{h.database.bytes === null ? "–" : bytes(h.database.bytes)}</span>
          <span className="tile-hint">D1's free plan allows 500 MB</span>
        </div>
        <div className="tile">
          <span className="tile-label">Files in storage</span>
          <span className="tile-value">{num((h.uploads.server ?? 0) + (h.uploads.own ?? 0))}</span>
          <span className="tile-hint">{num(h.uploads.server ?? 0)} on the server's, {num(h.uploads.own ?? 0)} in projects' own</span>
        </div>
        <div className="tile">
          <span className="tile-label">Running since</span>
          <span className="tile-value small-value">{ago(h.startedAt, h.now)}</span>
          <span className="tile-hint">{h.runtime === "Cloudflare Workers" ? "This Worker copy (they restart often)" : "This server process"}</span>
        </div>
      </div>

      <section className="card stack">
        <div className="admin-head-row">
          <h2>Checks</h2>
          <button className="btn ghost small" onClick={load}>
            Refresh
          </button>
        </div>
        <ul className="check-steps">
          {checks.map((c) => (
            <li key={c.text}>
              <span aria-hidden="true" className={c.ok ? "ok-dot" : "warn-dot"} />
              <span>
                <span className="sr-only">{c.ok ? "Fine: " : "Look at this: "}</span>
                {c.text}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <div className="admin-head-row">
          <h2>Unexpected errors</h2>
          {errors && errors.length > 0 && (
            <Careful label="Clear" onRun={async () => (await api("/admin/errors", { method: "DELETE" }), load())}>
              Clears the list. New errors still show up here.
            </Careful>
          )}
        </div>
        {!errors ? (
          <p className="muted small">Loading…</p>
        ) : !errors.length ? (
          <p className="muted small">None. Errors from requests and the email job show up here, the newest 300.</p>
        ) : (
          <ul className="admin-log">
            {errors.map((e) => (
              <li key={e.id}>
                <span className="muted small">{formatDateTime(e.createdAt)}</span>
                <span>
                  <code>{e.source}</code> {e.message}
                  {e.stack && (
                    <>
                      {" "}
                      <button className="link" onClick={() => setOpenErr(openErr === e.id ? null : e.id)} aria-expanded={openErr === e.id}>
                        {openErr === e.id ? "Hide details" : "Details"}
                      </button>
                      {openErr === e.id && <pre className="admin-stack">{e.stack}</pre>}
                    </>
                  )}
                </span>
                <span />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="admin-two">
        <section className="card stack">
          <h2>Setup</h2>
          <table className="table">
            <tbody>
              <tr><td>Address</td><td>{h.setup.publicUrl}</td></tr>
              <tr><td>Sign-in</td><td>{h.setup.signIn.join(", ")}</td></tr>
              <tr><td>Emails per account a month</td><td>{h.setup.emailMonthlyCap || "No limit"}</td></tr>
              <tr><td>Videos per account</td><td>{h.setup.videoUploadCap || "No limit"}</td></tr>
              <tr><td>"Made with Laurels" badge</td><td>{h.setup.badge ? "On" : "Off"}</td></tr>
              <tr><td>Admins</td><td>{h.setup.admins}</td></tr>
            </tbody>
          </table>
          <p className="muted small">These come from the server's settings (wrangler.toml or .env). Change them there and redeploy.</p>
        </section>
        <section className="card stack">
          <h2>Rows</h2>
          <table className="table">
            <tbody>
              {Object.entries(h.database.rows).map(([t, n]) => (
                <tr key={t}>
                  <td>{TABLE_WORDS[t] ?? t}</td>
                  <td className="right">{num(n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
