import { useCallback, useEffect, useState } from "react";
import type { SalesSettings } from "@laurels/shared";
import { api, copy, formatDateTime, navigate, useUnsaved, type Project } from "./lib.ts";
import { useSmooth } from "./motion.tsx";

interface SalesInfo {
  webhookUrl: string;
  stripeConnected: boolean;
  /** How emails go out: the project's own sender (Connections), the server's, or none. */
  sender: { own: boolean; address: string } | null;
  monthlyCap: number;
  sentThisMonth: number;
  recent: { id: string; kind: string; toEmail: string; status: string; note: string | null; sendAt: string; sentAt: string | null }[];
}

type Msg = { ok: boolean; text: string } | null;

export function SalesTab({ project, onSaved }: { project: Project; onSaved: (p: Project) => void }) {
  const [info, setInfo] = useState<SalesInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<SalesInfo>(`/projects/${project.id}/sales`).then(setInfo).catch((e: Error) => setError(e.message));
  }, [project.id]);
  useEffect(load, [load]);

  if (error) return <div className="alert">{error}</div>;
  if (!info) return <p className="muted">Loading…</p>;

  return (
    <div className="split">
      <section className="stack">
        <StripeCard project={project} info={info} onChange={load} />
        <EmailCard project={project} onSaved={onSaved} canSend={Boolean(info.sender)} />
        <RecentCard info={info} />
      </section>
      <SenderCard project={project} info={info} />
    </div>
  );
}

function Message({ msg }: { msg: Msg }) {
  return msg ? <div className={msg.ok ? "notice" : "alert"} role="status">{msg.text}</div> : null;
}

function StripeCard({ project, info, onChange }: { project: Project; info: SalesInfo; onChange: () => void }) {
  const [smooth] = useSmooth();
  const [secret, setSecret] = useState("");
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function save(value: string) {
    setMsg(null);
    try {
      await api(`/projects/${project.id}/sales/secrets`, { method: "PUT", body: { stripeWebhookSecret: value } });
      setSecret("");
      setMsg({ ok: true, text: value ? "Stripe connected." : "Stripe disconnected." });
      onChange();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <div ref={smooth} className="card stack">
      <div className="card-title">
        <h2>1. Connect Stripe</h2>
        {info.stripeConnected ? <span className="status approved">Connected</span> : <span className="status hidden">Not connected</span>}
      </div>
      <ol className="steps small">
        <li>In Stripe, open <strong>Developers → Webhooks → Add endpoint</strong>.</li>
        <li>
          Paste this endpoint URL:
          <div className="copy-row">
            <input readOnly value={info.webhookUrl} aria-label="Webhook URL" />
            <button className="btn secondary small" onClick={async () => setCopied(await copy(info.webhookUrl))}>{copied ? "Copied" : "Copy"}</button>
          </div>
        </li>
        <li>Select the events <code>checkout.session.completed</code> and <code>charge.succeeded</code>.</li>
        <li>Copy the endpoint's <strong>Signing secret</strong> (starts with <code>whsec_</code>) and paste it here:</li>
      </ol>
      <div className="copy-row">
        <input type="password" value={secret} placeholder={info.stripeConnected ? "••••••• (saved)" : "whsec_…"} onChange={(e) => setSecret(e.target.value.trim())} aria-label="Stripe signing secret" autoComplete="off" />
        <button className="btn small" disabled={!secret} onClick={() => save(secret)}>Save</button>
        {info.stripeConnected && <button className="btn ghost small danger" onClick={() => save("")}>Disconnect</button>}
      </div>
      <Message msg={msg} />
    </div>
  );
}

function EmailCard({ project, onSaved, canSend }: { project: Project; onSaved: (p: Project) => void; canSend: boolean }) {
  const [smooth] = useSmooth();
  const [s, setS] = useState<SalesSettings>(project.settings.sales);
  const [saved, setSaved] = useState(true);
  useUnsaved(!saved);
  const [msg, setMsg] = useState<Msg>(null);
  const set = <K extends keyof SalesSettings>(k: K, v: SalesSettings[K]) => {
    setS((x) => ({ ...x, [k]: v }));
    setSaved(false);
    setMsg(null);
  };

  async function save() {
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { sales: s } } }));
      setSaved(true);
      setMsg({ ok: true, text: "Saved." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  async function test() {
    setMsg(null);
    try {
      const r = await api<{ sentTo: string }>(`/projects/${project.id}/sales/test-email`, { method: "POST" });
      setMsg({ ok: true, text: `Test email sent to ${r.sentTo}.` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <div ref={smooth} className="card stack">
      <h2>2. The email</h2>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => set("enabled", e.target.checked)} />
        <strong>Ask buyers for a testimonial</strong>
      </label>
      <div className="two-col">
        <label className="field">
          <span>Send after (days)</span>
          <input type="number" min={0} max={60} value={s.delayDays} onChange={(e) => set("delayDays", Math.max(0, Math.min(60, Number(e.target.value) || 0)))} />
        </label>
        <label className="field">
          <span>Sender name</span>
          <input value={s.fromName} placeholder={project.name} maxLength={80} onChange={(e) => set("fromName", e.target.value)} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={s.reminder} onChange={(e) => set("reminder", e.target.checked)} />
        Send one reminder
        {s.reminder && (
          <>
            {" "}after{" "}
            <input className="inline-number" type="number" min={1} max={30} value={s.reminderDays} aria-label="Reminder after days" onChange={(e) => set("reminderDays", Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />{" "}
            days
          </>
        )}
      </label>
      <label className="field">
        <span>Subject</span>
        <input value={s.subject} maxLength={120} onChange={(e) => set("subject", e.target.value)} />
      </label>
      <label className="field">
        <span>Message</span>
        <textarea rows={4} value={s.message} maxLength={1500} onChange={(e) => set("message", e.target.value)} />
        <span className="muted small">We add a greeting with their first name, a button to your form, and an unsubscribe link.</span>
      </label>
      <Message msg={msg} />
      <div className="row-buttons">
        <button className="btn" onClick={save} disabled={saved}>{saved ? "Saved" : "Save"}</button>
        <button className="btn secondary" onClick={test} disabled={!saved || !canSend}>Send me a test</button>
      </div>
    </div>
  );
}

function RecentCard({ info }: { info: SalesInfo }) {
  return (
    <div className="card stack">
      <h2>Recent emails</h2>
      {info.recent.length === 0 ? (
        <p className="muted small">None yet. They'll appear here after your next Stripe sale.</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>To</th><th>Type</th><th>Status</th><th>When</th></tr>
          </thead>
          <tbody>
            {info.recent.map((r) => (
              <tr key={r.id}>
                <td>{r.toEmail}</td>
                <td>{r.kind}</td>
                <td>
                  <span className={`status ${r.status === "sent" ? "approved" : r.status === "pending" ? "pending" : "hidden"}`}>{r.status}</span>
                  {r.note && <div className="muted small">{r.note}</div>}
                </td>
                <td className="small">{formatDateTime(r.sentAt ?? r.sendAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function SenderCard({ project, info }: { project: Project; info: SalesInfo }) {
  const [smooth] = useSmooth();
  const own = info.sender?.own;
  const full = !own && info.sender && info.monthlyCap > 0 && info.sentThisMonth >= info.monthlyCap;
  return (
    <aside ref={smooth} className="card settings stack sender-card" aria-label="Sender">
      <h2>Sender</h2>
      {own ? (
        <p className="small">Sending with <strong>your own email sender</strong> from {info.sender!.address}. No monthly limit.</p>
      ) : info.sender ? (
        <p className="small">
          Sending with the Laurels sender: <strong>{info.sentThisMonth}</strong>
          {info.monthlyCap > 0 ? <> of {info.monthlyCap}</> : null} emails this month.
        </p>
      ) : (
        <p className="small">There's no email sender yet, so these emails can't go out.</p>
      )}
      {full && <div className="alert small">Monthly limit reached. New emails wait as skipped until next month, or until you connect your own sender.</div>}
      {!own && <p className="muted small">Connect your own Resend or Amazon SES sender for unlimited emails from your own domain.</p>}
      <div>
        <button className="btn secondary small" onClick={() => navigate(`/app/p/${project.id}/connections`)}>{own ? "Change it in Connections" : "Connect your own email"}</button>
      </div>
    </aside>
  );
}
