import { useState } from "react";
import type { AlertSettings } from "@laurels/shared";
import { api, useUnsaved, type Project } from "./lib.ts";
import { External } from "./icons.tsx";
import { useSmooth } from "./motion.tsx";

type Result = { slack: string; discord: string };

export function AlertsCard({ project, onSaved }: { project: Project; onSaved: (p: Project) => void }) {
  const [smooth] = useSmooth();
  const [alerts, setAlerts] = useState<AlertSettings>(project.settings.alerts);
  const [saved, setSaved] = useState(true);
  useUnsaved(!saved);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: keyof AlertSettings, v: string) => {
    setAlerts((a) => ({ ...a, [k]: v.trim() }));
    setSaved(false);
    setMessage(null);
  };

  async function save() {
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { alerts } } }));
      setSaved(true);
      setMessage({ ok: true, text: "Saved." });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  async function test() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<Result>(`/projects/${project.id}/alerts/test`, { method: "POST" });
      const parts = (["slack", "discord"] as const)
        .filter((k) => r[k] !== "off")
        .map((k) => `${k === "slack" ? "Slack" : "Discord"}: ${r[k]}`);
      setMessage({ ok: parts.every((p) => p.endsWith("sent")), text: parts.join(" · ") });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const hasAny = Boolean(project.settings.alerts.slackWebhookUrl || project.settings.alerts.discordWebhookUrl);

  return (
    <aside ref={smooth} className="card settings" aria-label="Alerts">
      <h2>Alerts</h2>
      <p className="muted small">Get a message when a new testimonial arrives.</p>
      <label className="field">
        <span>Slack webhook URL</span>
        <input
          type="url"
          value={alerts.slackWebhookUrl}
          placeholder="https://hooks.slack.com/services/…"
          onChange={(e) => set("slackWebhookUrl", e.target.value)}
        />
        <a className="small" href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer">How to get one<External /></a>
      </label>
      <label className="field">
        <span>Discord webhook URL</span>
        <input
          type="url"
          value={alerts.discordWebhookUrl}
          placeholder="https://discord.com/api/webhooks/…"
          onChange={(e) => set("discordWebhookUrl", e.target.value)}
        />
        <a className="small" href="https://support.discord.com/hc/en-us/articles/228383668" target="_blank" rel="noreferrer">How to get one<External /></a>
      </label>
      {message && <div className={message.ok ? "notice" : "alert"} role="status">{message.text}</div>}
      <div className="row-buttons">
        <button className="btn" onClick={save} disabled={saved}>{saved ? "Saved" : "Save alerts"}</button>
        <button className="btn secondary" onClick={test} disabled={!saved || !hasAny || busy}>{busy ? "Sending…" : "Send test"}</button>
      </div>
    </aside>
  );
}
