import { useEffect, useState, type FormEvent } from "react";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@laurels/shared";
import { CopyField } from "./CopyField.tsx";
import { api, formatDateTime, type Project } from "./lib.ts";
import { External } from "./icons.tsx";
import { useSmooth } from "./motion.tsx";

interface Hook {
  id: string;
  url: string;
  events: WebhookEvent[];
  enabled: boolean;
  lastStatus: string | null;
  lastAt: string | null;
}

const EVENT_NAMES: Record<WebhookEvent, string> = {
  "testimonial.created": "A new response (testimonial or private feedback)",
  "testimonial.approved": "A testimonial is approved",
};

const GUIDE = "https://github.com/sudipta57/laurels/blob/main/docs/integrations/webhooks.md";

/** Webhooks: send new responses and approvals to Zapier, Make or your own code. */
export function WebhooksCard({ project }: { project: Project }) {
  const [smooth] = useSmooth();
  const [hooks, setHooks] = useState<Hook[] | null>(null);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>([...WEBHOOK_EVENTS]);
  const [secret, setSecret] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => api<Hook[]>(`/projects/${project.id}/webhooks`).then(setHooks).catch(() => setHooks([]));
  useEffect(() => {
    load();
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy("add");
    try {
      const made = await api<Hook & { secret: string }>(`/projects/${project.id}/webhooks`, { method: "POST", body: { url: url.trim(), events } });
      setSecret(made.secret);
      setUrl("");
      await load();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function test(h: Hook) {
    setMessage(null);
    setBusy(h.id);
    try {
      const r = await api<{ ok: boolean; status: string }>(`/projects/${project.id}/webhooks/${h.id}/test`, { method: "POST" });
      setMessage({ ok: r.ok, text: r.ok ? `Test sent: the address answered ${r.status}.` : `The test didn't go through: ${r.status}.` });
      await load();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function toggle(h: Hook) {
    await api(`/projects/${project.id}/webhooks/${h.id}`, { method: "PATCH", body: { enabled: !h.enabled } }).catch((err: Error) => setMessage({ ok: false, text: err.message }));
    await load();
  }

  async function remove(h: Hook) {
    if (!window.confirm(`Stop sending to ${h.url}?`)) return;
    await api(`/projects/${project.id}/webhooks/${h.id}`, { method: "DELETE" }).catch((err: Error) => setMessage({ ok: false, text: err.message }));
    await load();
  }

  return (
    <aside ref={smooth} className="card settings webhooks" aria-label="Webhooks">
      <h2>Webhooks</h2>
      <p className="muted small">
        Send new testimonials to Zapier, Make or your own code. Each one arrives as signed JSON with everything in your inbox, email included.{" "}
        <a href={GUIDE} target="_blank" rel="noreferrer">How to connect<External /></a>
      </p>

      {hooks?.map((h) => (
        <div key={h.id} className={`hook ${h.enabled ? "" : "off"}`}>
          <div className="hook-url" title={h.url}>{h.url}</div>
          <div className="muted small">
            {h.events.map((e) => EVENT_NAMES[e]).join(" · ")}
            {h.lastStatus && (
              <>
                {" · "}last: {/^2\d\d$/.test(h.lastStatus) ? "delivered" : `failed (${h.lastStatus})`}
                {h.lastAt && `, ${formatDateTime(h.lastAt)}`}
              </>
            )}
            {!h.enabled && " · paused"}
          </div>
          <div className="row-buttons">
            <button className="btn secondary small" disabled={busy === h.id || !h.enabled} onClick={() => test(h)}>
              {busy === h.id ? "Sending…" : "Send a test"}
            </button>
            <button className="btn ghost small" onClick={() => toggle(h)}>{h.enabled ? "Pause" : "Resume"}</button>
            <button className="btn ghost small danger" onClick={() => remove(h)}>Delete</button>
          </div>
        </div>
      ))}

      {secret && (
        <div className="stack secret-once">
          <CopyField label="Signing secret: copy it now, it won't be shown again" value={secret} />
          <span className="muted small">Use it to check the Laurels-Signature header, so you know a request really came from Laurels.</span>
          <button className="btn ghost small" onClick={() => setSecret(null)}>I've saved it</button>
        </div>
      )}

      {(hooks?.length ?? 0) < 5 && (
        <form className="stack" onSubmit={add}>
          <label className="field">
            <span>Webhook URL</span>
            <input type="url" required value={url} placeholder="https://hooks.zapier.com/hooks/catch/…" onChange={(e) => setUrl(e.target.value)} />
          </label>
          <fieldset className="field plain">
            <legend>Send</legend>
            {WEBHOOK_EVENTS.map((e) => (
              <label key={e} className="check">
                <input
                  type="checkbox"
                  checked={events.includes(e)}
                  onChange={(ev) => setEvents(ev.target.checked ? [...events, e] : events.filter((x) => x !== e))}
                />
                <span>{EVENT_NAMES[e]}</span>
              </label>
            ))}
          </fieldset>
          <button className="btn secondary small" disabled={busy === "add" || !url.trim() || !events.length}>
            {busy === "add" ? "Adding…" : "Add webhook"}
          </button>
        </form>
      )}
      {message && <div className={message.ok ? "notice" : "alert"} role="status">{message.text}</div>}
    </aside>
  );
}
