import { useCallback, useEffect, useMemo, useState } from "react";
import { api, formatDate, formatDateTime, navigate, useTitle } from "./lib.ts";
import { LineChart } from "./LineChart.tsx";
import { useSmooth } from "./motion.tsx";
import { AccountsTab, EmailsTab, HealthTab, ProjectsTab } from "./AdminManage.tsx";

/** The admin dashboard, for the people in ADMIN_EMAILS: the waitlist, who's let in, and the launch switch. */

export type AdminTab = "overview" | "waitlist" | "accounts" | "projects" | "emails" | "health" | "launch" | "activity";
export const ADMIN_TABS: { key: AdminTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "waitlist", label: "Waitlist" },
  { key: "accounts", label: "Accounts" },
  { key: "projects", label: "Projects" },
  { key: "emails", label: "Emails" },
  { key: "health", label: "Health" },
  { key: "launch", label: "Launch" },
  { key: "activity", label: "Activity" },
];

type SignupMode = "open" | "waitlist";
interface Settings {
  signupMode: SignupMode;
  signupModeFrom: "env" | "dashboard";
  fromEnv: SignupMode;
}
interface Overview {
  waitlist: { total: number; lastWeek: number; invited: number; perDay: { day: string; n: number }[]; sources: { source: string | null; n: number }[] };
  accounts: { total: number; lastWeek: number };
  projects: number;
  testimonials: { total: number; lastWeek: number };
  emails: { thisMonth: number; freeMonthly: number };
  settings: Settings;
}
interface Person {
  id: string;
  email: string;
  name: string | null;
  note: string | null;
  source: string | null;
  position: number;
  createdAt: string;
  welcomedAt: string | null;
  invitedAt: string | null;
}
interface Action {
  id: string;
  adminEmail: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

const num = (n: number) => n.toLocaleString();

export function AdminPage({ tab }: { tab: AdminTab }) {
  useTitle(ADMIN_TABS.find((t) => t.key === tab)!.label, "Admin");
  return (
    <div className="stack admin">
      <div className="page-head">
        <div>
          <p className="muted small">Runs this Laurels server</p>
          <h1>Admin</h1>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Admin">
        {ADMIN_TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "active" : ""} onClick={() => navigate(t.key === "overview" ? "/app/admin" : `/app/admin/${t.key}`)}>
            {t.label}
          </button>
        ))}
      </div>
      {
        {
          overview: <OverviewTab />,
          waitlist: <WaitlistTab />,
          accounts: <AccountsTab />,
          projects: <ProjectsTab />,
          emails: <EmailsTab />,
          health: <HealthTab />,
          launch: <LaunchTab />,
          activity: <ActivityTab />,
        }[tab]
      }
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {hint && <span className="tile-hint">{hint}</span>}
    </div>
  );
}

/* ---------- Overview ---------- */

function OverviewTab() {
  const [o, setO] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Overview>("/admin/overview").then(setO, (e: Error) => setError(e.message));
  }, []);

  // Every one of the last 30 days, with the days nobody joined as zeros.
  const chart = useMemo(() => {
    if (!o) return null;
    const by = new Map(o.waitlist.perDay.map((d) => [d.day, d.n]));
    const days: string[] = [];
    for (let i = 29; i >= 0; i--) days.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
    return { days, values: days.map((d) => by.get(d) ?? 0) };
  }, [o]);

  if (error) return <div className="alert">{error}</div>;
  if (!o || !chart) return <p className="muted">Loading…</p>;
  const emailShare = o.emails.thisMonth / o.emails.freeMonthly;
  return (
    <div className="stack">
      <div className="tiles">
        <Tile label="On the waitlist" value={num(o.waitlist.total)} hint={`${num(o.waitlist.lastWeek)} this week`} />
        <Tile label="Invited" value={num(o.waitlist.invited)} hint={`${num(o.waitlist.total - o.waitlist.invited)} still waiting`} />
        <Tile label="Accounts" value={num(o.accounts.total)} hint={`${num(o.accounts.lastWeek)} this week`} />
        <Tile label="Projects" value={num(o.projects)} />
        <Tile label="Testimonials" value={num(o.testimonials.total)} hint={`${num(o.testimonials.lastWeek)} this week`} />
      </div>

      <section className="card stack">
        <div className="admin-mode">
          <span className={`status ${o.settings.signupMode === "open" ? "approved" : "pending"}`}>{o.settings.signupMode === "open" ? "Open to everyone" : "Waitlist"}</span>
          <span className="muted small">
            {o.settings.signupMode === "open" ? "Anyone can make an account." : "Only admins and people you invite can make an account."}{" "}
            <a href="/app/admin/launch" onClick={(e) => (e.preventDefault(), navigate("/app/admin/launch"))}>Change</a>
          </span>
        </div>
      </section>

      <section className="card stack">
        <h2>Waitlist joins</h2>
        {o.waitlist.total ? (
          <LineChart partialLast label="Waitlist joins per day, last 30 days" days={chart.days} series={[{ name: "Joined", color: "#FF6845", values: chart.values }]} />
        ) : (
          <p className="muted small">Nobody has joined yet. Share your home page.</p>
        )}
      </section>

      <div className="admin-two">
        <section className="card stack">
          <h2>Where they came from</h2>
          {o.waitlist.sources.length ? (
            <table className="table">
              <tbody>
                {o.waitlist.sources.map((s) => (
                  <tr key={s.source ?? ""}>
                    <td>{s.source ?? <span className="muted">Direct or unknown</span>}</td>
                    <td className="right">{num(s.n)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted small">Add <code>?ref=name</code> to the links you share to see which ones work.</p>
          )}
          <p className="muted small">Links with <code>?ref=</code> or <code>utm_source=</code> are counted by that name; other visitors by the site they came from.</p>
        </section>
        <section className="card stack">
          <h2>Emails this month</h2>
          <p className="tile-value">
            {num(o.emails.thisMonth)} <span className="muted small">of {num(o.emails.freeMonthly)} on Resend's free plan</span>
          </p>
          <div className="meter" role="img" aria-label={`${Math.round(emailShare * 100)}% of the free plan`}>
            <span style={{ width: `${Math.min(100, emailShare * 100)}%` }} />
          </div>
          <p className="muted small">Sale, Ask and team emails sent through the server, and waitlist welcomes. Sign-in emails and invitations come on top. Resend's free plan also allows 100 a day.</p>
        </section>
      </div>
    </div>
  );
}

/* ---------- Waitlist ---------- */

const PAGE = 50;

function WaitlistTab() {
  const [smooth] = useSmooth();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"" | "waiting" | "invited">("");
  const [sort, setSort] = useState<"oldest" | "newest">("oldest");
  const [rows, setRows] = useState<Person[] | null>(null);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [next, setNext] = useState(20);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Searching waits until typing stops.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(
    async (offset = 0) => {
      const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset), sort });
      if (query) params.set("q", query);
      if (status) params.set("status", status);
      const r = await api<{ total: number; rows: Person[] }>(`/admin/waitlist?${params}`);
      setTotal(r.total);
      setRows((old) => (offset ? [...(old ?? []), ...r.rows] : r.rows));
    },
    [query, status, sort],
  );
  useEffect(() => {
    setPicked(new Set());
    load().catch((e: Error) => setMsg({ ok: false, text: e.message }));
  }, [load]);

  async function invite(body: { ids: string[] } | { next: number }) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ invited: number; emailed: number; failed: string[]; canEmail?: boolean }>("/admin/waitlist/invite", { method: "POST", body });
      const text = !r.invited
        ? "Nobody left to invite."
        : r.canEmail === false
          ? `Invited ${r.invited}. This server can't send email, so tell them yourself to sign up at ${window.location.origin}/app/?signup.`
          : `Invited ${r.invited} and emailed ${r.emailed}.${r.failed.length ? ` These emails failed: ${r.failed.join(", ")}. Invite them again to retry.` : ""}`;
      setMsg({ ok: !r.failed.length, text });
      setPicked(new Set());
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function uninvite(ids: string[]) {
    if (!window.confirm(`Take back ${ids.length === 1 ? "this invitation" : `${ids.length} invitations`}? Until you open sign-up, they won't be able to use their account.`)) return;
    setBusy(true);
    try {
      await api("/admin/waitlist/uninvite", { method: "POST", body: { ids } });
      setMsg({ ok: true, text: `Took back ${ids.length}.` });
      setPicked(new Set());
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: Person) {
    if (!window.confirm(`Remove ${p.email} from the waitlist? This can't be undone.`)) return;
    try {
      await api(`/admin/waitlist/${p.id}`, { method: "DELETE" });
      setRows((r) => r?.filter((x) => x.id !== p.id) ?? null);
      setTotal((n) => n - 1);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const pickedRows = rows?.filter((r) => picked.has(r.id)) ?? [];
  const pickedWaiting = pickedRows.filter((r) => !r.invitedAt).map((r) => r.id);
  const pickedInvited = pickedRows.filter((r) => r.invitedAt).map((r) => r.id);
  const allPicked = !!rows?.length && rows.every((r) => picked.has(r.id));

  return (
    <div ref={smooth} className="stack">
      <section className="card stack">
        <h2>Let people in</h2>
        <p className="muted small">Each person gets an email saying it's their turn, with a link to make an account. They confirm their address before they can start. At most 40 at a time.</p>
        <div className="row-buttons admin-invite">
          <label className="inline">
            Invite the next{" "}
            <input className="inline-number" type="number" min={1} max={40} value={next} onChange={(e) => setNext(Math.max(1, Math.min(40, Number(e.target.value) || 1)))} aria-label="How many to invite" />{" "}
            in line
          </label>
          <button className="btn" disabled={busy} onClick={() => invite({ next })}>Invite</button>
        </div>
        {msg && <div className={msg.ok ? "notice" : "alert"} role="status">{msg.text}</div>}
      </section>

      <section className="card stack">
        <div className="admin-filters">
          <input type="search" placeholder="Search email, name or source" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the waitlist" />
          <div className="segmented" role="group" aria-label="Show">
            {([["", "Everyone"], ["waiting", "Waiting"], ["invited", "Invited"]] as const).map(([v, label]) => (
              <button key={v} className={status === v ? "active" : ""} aria-pressed={status === v} onClick={() => setStatus(v)}>{label}</button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Order">
            {([["oldest", "First in line"], ["newest", "Newest"]] as const).map(([v, label]) => (
              <button key={v} className={sort === v ? "active" : ""} aria-pressed={sort === v} onClick={() => setSort(v)}>{label}</button>
            ))}
          </div>
          <a className="btn secondary small" href="/api/admin/waitlist.csv" download>Export CSV</a>
        </div>

        {picked.size > 0 && (
          <div className="admin-bulk" role="region" aria-label="Picked people">
            <span>{picked.size} picked</span>
            {pickedWaiting.length > 0 && <button className="btn small" disabled={busy || pickedWaiting.length > 40} onClick={() => invite({ ids: pickedWaiting })}>Invite {pickedWaiting.length}</button>}
            {pickedInvited.length > 0 && <button className="btn secondary small" disabled={busy} onClick={() => invite({ ids: pickedInvited })}>Email again</button>}
            {pickedInvited.length > 0 && <button className="btn ghost small danger" disabled={busy} onClick={() => uninvite(pickedInvited)}>Take back</button>}
            <button className="btn ghost small" onClick={() => setPicked(new Set())}>Clear</button>
          </div>
        )}

        {!rows ? (
          <p className="muted">Loading…</p>
        ) : !rows.length ? (
          <p className="muted small">{query || status ? "Nobody matches." : "Nobody has joined yet."}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="table admin-table">
              <thead>
                <tr>
                  <th><label className="tap"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))} aria-label="Pick everyone shown" /></label></th>
                  <th>#</th>
                  <th>Email</th>
                  <th>Name</th>
                  <th>Source</th>
                  <th>Joined</th>
                  <th>Status</th>
                  <th><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className={picked.has(p.id) ? "picked" : ""}>
                    <td><label className="tap"><input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Pick ${p.email}`} /></label></td>
                    <td className="muted">{p.position}</td>
                    <td>
                      {p.email}
                      {p.note && <div className="muted small">{p.note}</div>}
                    </td>
                    <td>{p.name ?? <span className="muted">–</span>}</td>
                    <td>{p.source ?? <span className="muted">–</span>}</td>
                    <td title={formatDateTime(p.createdAt)}>{formatDate(p.createdAt)}</td>
                    <td>{p.invitedAt ? <span className="status approved" title={formatDateTime(p.invitedAt)}>Invited</span> : <span className="status hidden">Waiting</span>}</td>
                    <td><button className="btn ghost small" onClick={() => remove(p)} aria-label={`Remove ${p.email}`}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-more">
          <span className="muted small">{rows ? `${num(rows.length)} of ${num(total)}` : ""}</span>
          {rows && rows.length < total && <button className="btn secondary small" onClick={() => load(rows.length)}>Show more</button>}
        </div>
      </section>
    </div>
  );
}

/* ---------- Launch ---------- */

function LaunchTab() {
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    api<Settings>("/admin/settings").then(setS, (e: Error) => setError(e.message));
  }, []);

  async function choose(mode: SignupMode) {
    if (!s || mode === s.signupMode) return;
    const sure =
      mode === "open"
        ? window.confirm("Open sign-up to everyone? The home page drops the waitlist, and anyone can make an account right away.")
        : window.confirm("Go back to the waitlist? New sign-ups stop. People you invited keep their accounts; everyone else is shut out until you open again.");
    if (!sure) return;
    try {
      setS(await api<Settings>("/admin/settings", { method: "PUT", body: { signupMode: mode } }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <div className="alert">{error}</div>;
  if (!s) return <p className="muted">Loading…</p>;
  const options: { mode: SignupMode; title: string; text: string }[] = [
    { mode: "waitlist", title: "Waitlist", text: "The home page takes waitlist sign-ups. Only admins and people you invite can make an account and use Laurels." },
    { mode: "open", title: "Open to everyone", text: "The home page offers sign-up, and anyone can make an account. Use this on launch day." },
  ];
  return (
    <div className="stack">
      <section className="card stack">
        <h2>Who can sign up</h2>
        <div className="admin-modes" role="radiogroup" aria-label="Who can sign up">
          {options.map((o) => (
            <button key={o.mode} role="radio" aria-checked={s.signupMode === o.mode} className={`admin-mode-card${s.signupMode === o.mode ? " active" : ""}`} onClick={() => choose(o.mode)}>
              <strong>{o.title}</strong>
              <span className="muted small">{o.text}</span>
            </button>
          ))}
        </div>
        {saved && <div className="notice" role="status">Saved. Every server picks it up within 10 seconds.</div>}
        <p className="muted small">
          {s.signupModeFrom === "env"
            ? `Right now this comes from the server's settings (WAITLIST${s.fromEnv === "waitlist" ? "=on" : " not set"}). Choosing here overrides it, with no redeploy.`
            : `Chosen here. The server's own setting (WAITLIST${s.fromEnv === "waitlist" ? "=on" : " not set"}) no longer counts.`}
        </p>
      </section>
    </div>
  );
}

/* ---------- Activity ---------- */

const ACTION_WORDS: Record<string, string> = {
  "waitlist.invite": "Invited",
  "waitlist.uninvite": "Took back the invitation of",
  "waitlist.remove": "Removed from the waitlist",
  "waitlist.export": "Exported the waitlist:",
  "settings.signupMode": "Set sign-up to",
  "account.suspend": "Suspended",
  "account.unsuspend": "Lifted the suspension of",
  "account.signOut": "Signed out everywhere:",
  "account.confirmEmail": "Confirmed the email of",
  "account.delete": "Deleted the account",
  "project.takeDown": "Took down",
  "project.restore": "Put back up",
  "project.delete": "Deleted the project",
  "emails.retry": "Retried",
  "emails.cancel": "Cancelled",
  "job.run": "Ran the email job",
  "errors.clear": "Cleared",
};

function ActivityTab() {
  const [rows, setRows] = useState<Action[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Action[]>("/admin/actions").then(setRows, (e: Error) => setError(e.message));
  }, []);
  if (error) return <div className="alert">{error}</div>;
  if (!rows) return <p className="muted">Loading…</p>;
  return (
    <section className="card stack">
      <h2>What admins did</h2>
      <p className="muted small">The last 100 changes made here. This list can't be edited or cleared from the app.</p>
      {!rows.length ? (
        <p className="muted small">Nothing yet.</p>
      ) : (
        <ul className="admin-log">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="muted small">{formatDateTime(r.createdAt)}</span>
              <span>
                {ACTION_WORDS[r.action] ?? r.action} <strong>{r.action === "settings.signupMode" ? (r.target === "open" ? "open to everyone" : "waitlist") : r.target}</strong>
                {typeof r.detail?.reason === "string" && <span className="muted">: {r.detail.reason}</span>}
              </span>
              <span className="muted small">{r.adminEmail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
