import { useCallback, useEffect, useState } from "react";
import type { SalesSettings } from "@laurels/shared";
import { api, copy, type Project } from "./lib.ts";

interface SalesInfo {
  webhookUrl: string;
  stripeConnected: boolean;
  ownResendKey: boolean;
  emailFrom: string;
  instanceSender: boolean;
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
        <EmailCard project={project} onSaved={onSaved} canSend={info.instanceSender || info.ownResendKey} />
        <RecentCard info={info} />
      </section>
      <SenderCard project={project} info={info} onChange={load} />
    </div>
  );
}

function Message({ msg }: { msg: Msg }) {
  return msg ? <div className={msg.ok ? "notice" : "alert"} role="status">{msg.text}</div> : null;
}

function StripeCard({ project, info, onChange }: { project: Project; info: SalesInfo; onChange: () => void }) {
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
    <div className="card stack">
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
  const [s, setS] = useState<SalesSettings>(project.settings.sales);
  const [saved, setSaved] = useState(true);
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
    <div className="card stack">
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
                <td className="small">{new Date(r.sentAt ?? r.sendAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function SenderCard({ project, info, onChange }: { project: Project; info: SalesInfo; onChange: () => void }) {
  const [key, setKey] = useState("");
  const [from, setFrom] = useState(info.emailFrom);
  const [msg, setMsg] = useState<Msg>(null);

  async function save(body: Record<string, string>) {
    setMsg(null);
    try {
      await api(`/projects/${project.id}/sales/secrets`, { method: "PUT", body });
      setKey("");
      setMsg({ ok: true, text: "Saved." });
      onChange();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  const usingOwn = info.ownResendKey && info.emailFrom;
  return (
    <aside className="card settings">
      <h2>Sender</h2>
      {usingOwn ? (
        <p className="small">Sending with <strong>your own Resend key</strong> from {info.emailFrom}. No monthly limit.</p>
      ) : info.instanceSender ? (
        <p className="small">
          Sending with the Laurels sender: <strong>{info.sentThisMonth}</strong>
          {info.monthlyCap > 0 ? <> of {info.monthlyCap}</> : null} emails this month.
        </p>
      ) : (
        <p className="small">This server has no email sender. Add your own Resend key to send.</p>
      )}
      {info.monthlyCap > 0 && info.instanceSender && info.sentThisMonth >= info.monthlyCap && !usingOwn && (
        <div className="alert small">Monthly limit reached. New emails wait as skipped until you add your own key.</div>
      )}
      <h2>Your own Resend key</h2>
      <p className="muted small">Optional: unlimited emails from your own domain. Create a key at resend.com and verify your domain there.</p>
      <label className="field">
        <span>Resend API key</span>
        <input type="password" value={key} placeholder={info.ownResendKey ? "••••••• (saved)" : "re_…"} onChange={(e) => setKey(e.target.value.trim())} autoComplete="off" />
      </label>
      <label className="field">
        <span>From address</span>
        <input type="email" value={from} placeholder="hello@your-domain.com" onChange={(e) => setFrom(e.target.value.trim())} />
      </label>
      <Message msg={msg} />
      <div className="row-buttons">
        <button className="btn" disabled={!key && from === info.emailFrom} onClick={() => save({ ...(key ? { resendApiKey: key } : {}), emailFrom: from })}>Save</button>
        {info.ownResendKey && <button className="btn ghost small danger" onClick={() => save({ resendApiKey: "", emailFrom: "" })}>Remove</button>}
      </div>
    </aside>
  );
}
