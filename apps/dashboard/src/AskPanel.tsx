import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ASK_AGAIN_AFTER_DAYS, ASK_LIMIT, ASK_REMINDER_DAYS, parseRecipients, type AskSettings } from "@laurels/shared";
import { api, can, navigate, type Project } from "./lib.ts";
import { X } from "lucide-react";
import { useSmooth } from "./motion.tsx";

interface Sent {
  id: string;
  kind: "ask" | "ask_reminder";
  toEmail: string;
  toName: string | null;
  status: "pending" | "sent" | "skipped" | "failed";
  note: string | null;
  sendAt: string;
  sentAt: string | null;
  answered: boolean;
}
interface AskInfo {
  template: AskSettings;
  /** own: the project's Resend key; server: this server's sender, within the monthly cap. */
  sender: "own" | "server" | null;
  monthlyCap: number;
  sentThisMonth: number;
  recent: Sent[];
}
type Skip = { email: string; reason: "unsubscribed" | "already-left-one" | "recently-asked" };

const SKIP_REASONS: Record<Skip["reason"], string> = {
  unsubscribed: "unsubscribed from your emails",
  "already-left-one": "already left a testimonial",
  "recently-asked": `was asked in the last ${ASK_AGAIN_AFTER_DAYS} days`,
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Send people a request for a testimonial, with your own words. */
export function AskPanel({ project, onClose }: { project: Project; onClose: () => void }) {
  const [smoothRecent] = useSmooth();
  const [smooth] = useSmooth();
  const [info, setInfo] = useState<AskInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState("main");
  const [reminder, setReminder] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ queued: number; skipped: Skip[] } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(
    (fill = false) =>
      api<AskInfo>(`/projects/${project.id}/ask`)
        .then((i) => {
          setInfo(i);
          if (fill) {
            setSubject(i.template.subject);
            setMessage(i.template.message);
            setForm(project.settings.forms.some((f) => f.id === i.template.form) ? i.template.form : "main");
            setReminder(i.template.reminder);
          }
        })
        .catch((e: Error) => setError(e.message)),
    [project.id, project.settings.forms],
  );
  useEffect(() => void load(true), [load]);

  const parsed = useMemo(() => parseRecipients(people), [people]);
  const left = info && info.sender === "server" && info.monthlyCap > 0 ? Math.max(0, info.monthlyCap - info.sentThisMonth) : null;
  const tooMany = parsed.people.length > ASK_LIMIT;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await api<{ queued: number; skipped: Skip[] }>(`/projects/${project.id}/ask`, {
        method: "POST",
        body: { people: parsed.people, subject, message, form, reminder },
      });
      setResult(r);
      setPeople("");
      // They go out in the background: look again in a moment to show them as sent.
      await load();
      window.setTimeout(() => void load(), 2500);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(s: Sent) {
    setError(null);
    try {
      await api(`/projects/${project.id}/ask/${s.id}`, { method: "DELETE" });
    } catch (err) {
      setError((err as Error).message);
    }
    await load();
  }

  const firstName = parsed.people.find((p) => p.name)?.name?.split(/\s+/)[0] ?? null;
  const recent = info?.recent ?? [];
  const shown = showAll ? recent : recent.slice(0, 5);

  return (
    <section ref={smooth} className="card import-panel" aria-label="Ask for testimonials by email">
      <div className="import-head">
        <h2 className="panel-title">Ask by email</h2>
        <button className="btn ghost small" onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button>
      </div>

      {info?.sender === null ? (
        <div className="alert">
          There's no way to send email yet.{" "}
          {can(project, "admin") ? (
            <>
              Connect your own email in{" "}
              <button className="link" onClick={() => navigate(`/app/p/${project.id}/connections`)}>Connections</button>.
            </>
          ) : (
            "An admin can connect your own email in Connections."
          )}
        </div>
      ) : info ? (
        <p className="muted small">
          {info.sender === "own"
            ? "Emails go out from your own address, with your project's name."
            : `Emails go out from this server's address, with your project's name.${left !== null ? ` ${left} of ${info.monthlyCap} left this month.` : ""}`}{" "}
          Each one has an unsubscribe link, and people who already left a testimonial aren't asked.
        </p>
      ) : null}

      {error && <div className="alert">{error}</div>}
      {result && (
        <div className="notice" role="status">
          {result.queued ? `Sending to ${result.queued} ${result.queued === 1 ? "person" : "people"} now.` : "Nobody new to send to."}
          {result.skipped.length > 0 && (
            <ul className="ask-skipped">
              {result.skipped.map((s) => (
                <li key={s.email}>
                  {s.email} {SKIP_REASONS[s.reason]}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form className="stack" onSubmit={submit}>
        <fieldset className="readonly stack" disabled={!info || info.sender === null}>
          <label className="field">
            <span>Who to ask</span>
            <textarea
              rows={4}
              value={people}
              placeholder={"Ana Lima <ana@example.com>\nben@example.com"}
              onChange={(e) => (setPeople(e.target.value), setResult(null))}
              required
            />
            <span className="muted small">
              {parsed.people.length
                ? `${parsed.people.length} ${parsed.people.length === 1 ? "person" : "people"}${tooMany ? `: ${ASK_LIMIT} at a time at most` : ""}. `
                : `One per line, up to ${ASK_LIMIT}. `}
              A name makes it friendlier: “Hi Ana”.
            </span>
            {parsed.invalid.length > 0 && (
              <span className="small warn">No email address in: {parsed.invalid.slice(0, 3).join(", ")}{parsed.invalid.length > 3 ? ` and ${parsed.invalid.length - 3} more` : ""}</span>
            )}
          </label>
          {project.settings.forms.length > 0 && (
            <label className="field">
              <span>The link opens</span>
              <select value={form} onChange={(e) => setForm(e.target.value)}>
                <option value="main">Main form</option>
                {project.settings.forms.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Subject</span>
            <input value={subject} maxLength={120} required onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="field">
            <span>Message</span>
            <textarea rows={4} value={message} maxLength={1500} required onChange={(e) => setMessage(e.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
            Send one reminder after {ASK_REMINDER_DAYS} days if they haven't answered
          </label>

          <div className="ask-preview" aria-label="Preview">
            <p className="muted small">Preview</p>
            <p>{firstName ? `Hi ${firstName},` : "Hi,"}</p>
            <p className="ask-preview-message">{message || " "}</p>
            <span className="ask-preview-button">Share a few words</span>
            <p className="muted">— {project.name}</p>
          </div>

          <div className="row-buttons">
            <button className="btn" type="submit" disabled={busy || !parsed.people.length || tooMany || !subject.trim() || !message.trim()}>
              {busy ? "Sending…" : parsed.people.length > 1 ? `Send to ${parsed.people.length} people` : "Send"}
            </button>
          </div>
        </fieldset>
      </form>

      {recent.length > 0 && (
        <div className="stack tight">
          <h3 className="panel-subtitle">Recent requests</h3>
          <ul ref={smoothRecent} className="ask-recent">
            {shown.map((s) => (
              <li key={s.id}>
                <div className="ask-who">
                  <strong>{s.toName ?? s.toEmail}</strong>
                  {s.toName && <span className="muted small"> {s.toEmail}</span>}
                </div>
                <span className="muted small">
                  {s.kind === "ask_reminder" ? "Reminder" : "Request"}
                  {" · "}
                  {s.status === "sent"
                    ? `sent ${day(s.sentAt ?? s.sendAt)}`
                    : s.status === "pending"
                      ? new Date(s.sendAt).getTime() > Date.now() + 60_000
                        ? `goes ${day(s.sendAt)}`
                        : "sending…"
                      : s.status === "skipped"
                        ? `not sent: ${s.note ?? "skipped"}`
                        : `failed: ${s.note ?? "unknown error"}`}
                </span>
                {s.answered && s.kind === "ask" && <span className="status approved">answered</span>}
                {s.status === "pending" && new Date(s.sendAt).getTime() > Date.now() + 60_000 && (
                  <button className="btn ghost small" onClick={() => cancel(s)}>Cancel</button>
                )}
              </li>
            ))}
          </ul>
          {recent.length > 5 && (
            <button className="link small" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${recent.length}`}</button>
          )}
        </div>
      )}
    </section>
  );
}
