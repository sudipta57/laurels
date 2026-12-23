import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CopyField } from "./CopyField.tsx";
import { api, ApiError, can, formatDate, navigate, type Project } from "./lib.ts";
import { External } from "./icons.tsx";
import { Check, X } from "lucide-react";
import { useSmooth } from "./motion.tsx";

export interface ConnectionsInfo {
  storage: {
    /** Editors get only the provider and when it was checked; admins get the rest. */
    own: { provider: "s3"; endpoint?: string; bucket?: string; region?: string; publicUrl?: string; accessKeyId?: string; checkedAt: string | null } | null;
    server: boolean;
    videoCap: number;
    videosUsed: number;
    corsRules: unknown[];
  };
  email: {
    own: { provider: "resend" | "ses"; from: string; region?: string; accessKeyId?: string } | null;
    server: boolean;
    working: boolean;
    monthlyCap: number;
    sentThisMonth: number;
  };
  stripe: { connected: boolean };
}

type Step = { id: string; ok: boolean; message: string };
type Msg = { ok: boolean; text: string } | null;

const GUIDES = "https://github.com/sudipta57/laurels/blob/main/docs/connections/";

/** What's connected, for the tab and for hints elsewhere (forms, Ask by email). Editors and up can read it. */
export function useConnections(projectId: string, enabled = true) {
  const [info, setInfo] = useState<ConnectionsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!enabled) return;
    api<ConnectionsInfo>(`/projects/${projectId}/connections`).then(setInfo).catch((e: Error) => setError(e.message));
  }, [projectId, enabled]);
  useEffect(load, [load]);
  return { info, error, load };
}

function Message({ msg }: { msg: Msg }) {
  return msg ? <div className={msg.ok ? "notice" : "alert"} role="status">{msg.text}</div> : null;
}

function Status({ tone, children }: { tone: "own" | "server" | "off"; children: ReactNode }) {
  return <span className={`status ${tone === "own" ? "approved" : tone === "server" ? "private" : "hidden"}`}>{children}</span>;
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ul className="check-steps">
      {steps.map((s) => (
        <li key={s.id} className={s.ok ? "ok" : "bad"}>
          <span className="check-icon" aria-hidden="true">{s.ok ? <Check size={16} strokeWidth={2.5} /> : <X size={16} strokeWidth={2.5} />}</span>
          <span className="sr-only">{s.ok ? "Passed: " : "Failed: "}</span>
          {s.message}
        </li>
      ))}
    </ul>
  );
}

/** Where uploads would go: the project's own bucket, the server's storage (or its free videos used up), or nowhere. */
export function uploadState(info: ConnectionsInfo): "own" | "server" | "full" | "none" {
  const s = info.storage;
  if (s.own) return "own";
  if (!s.server) return "none";
  return s.videoCap > 0 && s.videosUsed >= s.videoCap ? "full" : "server";
}

/** A short note under the form editor's video and photo switches, when uploads can't happen (or are running out). */
export function UploadHint({ project, info, kind }: { project: Project; info: ConnectionsInfo | null; kind: "video" | "photo" }) {
  if (!info) return null;
  const state = uploadState(info);
  const admin = can(project, "admin");
  const fix = (text: string) =>
    admin ? (
      <button className="link" onClick={() => navigate(`/app/p/${project.id}/connections`)}>{text}</button>
    ) : (
      <>An admin can connect a bucket in Connections.</>
    );
  if (state === "none") {
    return kind === "video" ? (
      <p className="muted small toggle-hint">This server has no storage, so people can paste a YouTube or Loom link but can't record one. {fix("Connect your own bucket")}</p>
    ) : (
      <p className="muted small toggle-hint">Photos need storage, and this server has none. {fix("Connect your own bucket")}</p>
    );
  }
  if (kind === "video" && state === "full") {
    return <p className="warn small toggle-hint">The free uploaded videos are used up, so people paste a YouTube or Loom link instead. {fix("Connect your own bucket for unlimited")}</p>;
  }
  if (kind === "video" && state === "server" && info.storage.videoCap > 0) {
    return <p className="muted small toggle-hint">{info.storage.videosUsed} of {info.storage.videoCap} free uploaded videos used, across your projects.</p>;
  }
  return null;
}

/** Connections: the project's own storage bucket and email sender, plus where Stripe and AI stand. Admins only. */
export function ConnectionsTab({ project, publicUrl }: { project: Project; publicUrl: string }) {
  const [smooth] = useSmooth();
  const { info, error, load } = useConnections(project.id);
  if (error) return <div className="alert">{error}</div>;
  if (!info) return <p className="muted">Loading…</p>;
  return (
    <div ref={smooth} className="stack connections">
      <p className="muted lead-note">
        Laurels works without any of these. Connect your own services for more room, your own email domain, or to keep
        files in your own account. Keys are encrypted, and never shown again once saved.
      </p>
      <StorageCard project={project} info={info} publicUrl={publicUrl} onChange={load} />
      <EmailCard project={project} info={info} onChange={load} />
      <div className="connections-pair">
        <StripeCard project={project} info={info} />
        <AiCard />
      </div>
    </div>
  );
}

function StorageCard({ project, info, publicUrl, onChange }: { project: Project; info: ConnectionsInfo; publicUrl: string; onChange: () => void }) {
  const [smooth] = useSmooth();
  const s = info.storage;
  const own = s.own;
  const [editing, setEditing] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const blank = { endpoint: "", bucket: "", region: "auto", accessKeyId: "", secretAccessKey: "", publicUrl: "" };
  const [form, setForm] = useState(blank);
  const set = (k: keyof typeof blank, v: string) => setForm((f) => ({ ...f, [k]: v.trim() }));

  function startEditing() {
    setForm(own ? { endpoint: own.endpoint ?? "", bucket: own.bucket ?? "", region: own.region ?? "auto", accessKeyId: "", secretAccessKey: "", publicUrl: own.publicUrl ?? "" } : blank);
    setSteps(null);
    setMsg(null);
    setEditing(true);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    setSteps(null);
    try {
      const r = await api<{ steps: Step[] }>(`/projects/${project.id}/connections/storage`, { method: "PUT", body: form });
      setSteps(r.steps);
      setMsg({ ok: true, text: "Connected. New photos and videos go to your bucket." });
      setEditing(false);
      onChange();
    } catch (e) {
      const data = e instanceof ApiError ? (e.data as { steps?: Step[] } | undefined) : undefined;
      if (data?.steps) setSteps(data.steps);
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function checkAgain() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ ok: boolean; steps: Step[] }>(`/projects/${project.id}/connections/storage/check`, { method: "POST" });
      setSteps(r.steps);
      setMsg(r.ok ? { ok: true, text: "Everything still works." } : { ok: false, text: "Something changed at the bucket. See below." });
      onChange();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    const back = s.server ? "New uploads will go to this server's storage again." : "The form will stop taking photos and recorded videos.";
    if (!window.confirm(`Disconnect your bucket? Files already in it stay there and keep showing. ${back}`)) return;
    try {
      await api(`/projects/${project.id}/connections/storage`, { method: "DELETE" });
      setSteps(null);
      setMsg({ ok: true, text: "Disconnected." });
      onChange();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }

  const capped = !own && s.server && s.videoCap > 0;
  const full = capped && s.videosUsed >= s.videoCap;
  const host = (url: string) => url.replace(/^https?:\/\//, "");

  return (
    <section ref={smooth} className="card stack">
      <div className="card-title">
        <h2>Photo and video uploads</h2>
        {own ? <Status tone="own">Your bucket</Status> : s.server ? <Status tone="server">Laurels storage</Status> : <Status tone="off">Not connected</Status>}
      </div>

      {own ? (
        <p className="small">
          {own.bucket ? (
            <>
              Uploads go to <strong>{own.bucket}</strong> and show from {host(own.publicUrl ?? "")}. Key {own.accessKeyId}.
            </>
          ) : (
            <>Uploads go to the project's own bucket.</>
          )}
          {own.checkedAt && <span className="muted"> Last checked {formatDate(own.checkedAt)}.</span>}
        </p>
      ) : s.server ? (
        capped ? (
          <>
            <p className="small">
              Uploads go to this server's storage. <strong>{Math.min(s.videosUsed, s.videoCap)} of {s.videoCap}</strong> free uploaded videos used, across
              all your projects. Photos, and YouTube or Loom links, don't count.
            </p>
            <div className="meter" role="img" aria-label={`${s.videosUsed} of ${s.videoCap} free videos used`}>
              <span style={{ width: `${Math.min(100, (s.videosUsed / s.videoCap) * 100)}%` }} className={full ? "full" : ""} />
            </div>
            {full && <p className="warn small">The free videos are used up, so the form now asks for a YouTube or Loom link instead. Connect your own bucket for unlimited videos.</p>}
          </>
        ) : (
          <p className="small">Uploads go to this server's storage, with no limit.</p>
        )
      ) : (
        <p className="small">
          This server has no storage, so your forms can't take photos or recorded videos (YouTube and Loom links still work). Connect your own bucket to turn them on.
        </p>
      )}

      {!editing && (
        <div className="row-buttons">
          {own ? (
            <>
              <button className="btn secondary small" disabled={busy} onClick={checkAgain}>{busy ? "Checking…" : "Check again"}</button>
              <button className="btn secondary small" onClick={startEditing}>Change</button>
              <button className="btn ghost small danger" onClick={disconnect}>Disconnect</button>
            </>
          ) : (
            <button className="btn small" onClick={startEditing}>Connect your own bucket</button>
          )}
        </div>
      )}

      {editing && (
        <div className="stack connect-form">
          <p className="muted small">
            Any S3-compatible storage works: Cloudflare R2, Amazon S3, Backblaze B2 and others. Laurels uploads straight from your
            form to the bucket, and shows files from its public address.
          </p>
          <details className="help-box">
            <summary>How to set up a Cloudflare R2 bucket</summary>
            <ol className="steps small">
              <li>In Cloudflare, open <strong>R2 object storage</strong> and create a bucket.</li>
              <li>
                In the bucket's <strong>Settings</strong>, under <strong>Custom Domains</strong>, add a domain of yours. Its address is the
                <strong> public address</strong> below. (The <strong>Public Development URL</strong> works for trying it out, but Cloudflare limits its traffic.)
              </li>
              <li>
                Still in <strong>Settings</strong>, under <strong>CORS Policy</strong>, choose <strong>Add CORS policy</strong>, then the <strong>JSON</strong> tab, and paste this:
                <CopyField label="CORS rule" value={JSON.stringify(s.corsRules, null, 2)} multiline />
              </li>
              <li>
                Back on <strong>R2 object storage</strong>, next to <strong>API Tokens</strong> choose <strong>Manage</strong>, create an Account API token with
                <strong> Object Read &amp; Write</strong> for this bucket, and copy the <strong>Access Key ID</strong>, <strong>Secret Access Key</strong> and the S3 endpoint
                (<code>https://&lt;account-id&gt;.r2.cloudflarestorage.com</code>).
              </li>
            </ol>
            <a className="small" href={`${GUIDES}storage.md`} target="_blank" rel="noreferrer">Amazon S3, Backblaze B2 and more<External /></a>
          </details>
          <div className="two-col">
            <label className="field">
              <span>S3 endpoint</span>
              <input value={form.endpoint} placeholder="https://<account-id>.r2.cloudflarestorage.com" onChange={(e) => set("endpoint", e.target.value)} />
            </label>
            <label className="field">
              <span>Bucket</span>
              <input value={form.bucket} placeholder="acme-testimonials" onChange={(e) => set("bucket", e.target.value)} />
            </label>
            <label className="field">
              <span>Access key ID</span>
              <input value={form.accessKeyId} placeholder={own ? `${own.accessKeyId} (saved)` : ""} onChange={(e) => set("accessKeyId", e.target.value)} autoComplete="off" />
            </label>
            <label className="field">
              <span>Secret access key</span>
              <input type="password" value={form.secretAccessKey} placeholder={own ? "••••••• (saved)" : ""} onChange={(e) => set("secretAccessKey", e.target.value)} autoComplete="off" />
            </label>
            <label className="field">
              <span>Public address <span className="muted">(where files can be seen)</span></span>
              <input value={form.publicUrl} placeholder="https://media.your-domain.com" onChange={(e) => set("publicUrl", e.target.value)} />
            </label>
            <label className="field">
              <span>Region <span className="muted">(auto for R2)</span></span>
              <input value={form.region} placeholder="auto" onChange={(e) => set("region", e.target.value)} />
            </label>
          </div>
          {own && <p className="muted small">Enter the access key ID and secret again to change them; leave both empty to keep the saved ones.</p>}
          <p className="muted small">
            Laurels checks the bucket before saving: it writes a small test file, reads it from the public address, checks uploads are allowed
            from {publicUrl}, then deletes the file.
          </p>
          <div className="row-buttons">
            <button className="btn" disabled={busy || !form.endpoint || !form.bucket || !form.publicUrl || (own ? Boolean(form.secretAccessKey) && !form.accessKeyId : !form.accessKeyId || !form.secretAccessKey)} onClick={save}>
              {busy ? "Checking…" : "Check and save"}
            </button>
            <button className="btn ghost small" onClick={() => (setEditing(false), setSteps(null), setMsg(null))}>Cancel</button>
          </div>
        </div>
      )}
      <Message msg={msg} />
      {steps && <Steps steps={steps} />}
      {steps?.some((x) => x.id === "uploads" && !x.ok && x.message.includes("CORS")) && (
        <CopyField label="The CORS rule to add (bucket Settings → CORS Policy → JSON)" value={JSON.stringify(s.corsRules, null, 2)} multiline />
      )}
    </section>
  );
}

function EmailCard({ project, info, onChange }: { project: Project; info: ConnectionsInfo; onChange: () => void }) {
  const [smooth] = useSmooth();
  const e = info.email;
  const own = e.own;
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<"resend" | "ses">(own?.provider ?? "resend");
  const [form, setForm] = useState({ from: "", apiKey: "", region: "", accessKeyId: "", secretAccessKey: "" });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v.trim() }));

  function startEditing() {
    setProvider(own?.provider ?? "resend");
    setForm({ from: own?.from ?? "", apiKey: "", region: own?.region ?? "", accessKeyId: "", secretAccessKey: "" });
    setMsg(null);
    setEditing(true);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const body =
        provider === "resend"
          ? { provider, from: form.from, apiKey: form.apiKey }
          : { provider, from: form.from, region: form.region, accessKeyId: form.accessKeyId || undefined, secretAccessKey: form.secretAccessKey };
      await api(`/projects/${project.id}/connections/email`, { method: "PUT", body });
      setEditing(false);
      setMsg({ ok: true, text: "Saved. Send a test email to make sure it works." });
      onChange();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ sentTo: string }>(`/projects/${project.id}/connections/email/test`, { method: "POST" });
      setMsg({ ok: true, text: `Test email sent to ${r.sentTo}.` });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    const back = e.server ? "Emails will go out through this server's sender again, within its monthly limit." : "Emails will stop going out until you connect a sender.";
    if (!window.confirm(`Disconnect your email sender? ${back}`)) return;
    try {
      await api(`/projects/${project.id}/connections/email`, { method: "DELETE" });
      setMsg({ ok: true, text: "Disconnected." });
      onChange();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  // Changing an SES connection needs the key ID again only when the secret changes.
  const sameSes = own?.provider === "ses" && provider === "ses";
  const canSave =
    Boolean(form.from) &&
    (provider === "resend"
      ? Boolean(form.apiKey) || own?.provider === "resend"
      : Boolean(form.region) && (sameSes ? !form.secretAccessKey || Boolean(form.accessKeyId) : Boolean(form.accessKeyId && form.secretAccessKey)));
  const full = !own && e.server && e.monthlyCap > 0 && e.sentThisMonth >= e.monthlyCap;

  return (
    <section ref={smooth} className="card stack">
      <div className="card-title">
        <h2>Email</h2>
        {own ? <Status tone="own">Your sender</Status> : e.server ? <Status tone="server">Laurels sender</Status> : <Status tone="off">Not connected</Status>}
      </div>
      {own ? (
        <p className="small">
          Emails go out from <strong>{own.from}</strong> through {own.provider === "ses" ? `Amazon SES (${own.region})` : "Resend"}, with no monthly limit.
        </p>
      ) : e.server ? (
        <p className="small">
          Emails go out through this server's sender: <strong>{e.sentThisMonth}</strong>
          {e.monthlyCap > 0 ? <> of {e.monthlyCap}</> : null} this month, across all your projects. Connect your own for unlimited emails from your own domain.
        </p>
      ) : (
        <p className="small">This server has no email sender, so sale emails, Ask by email and team invites can't go out until you connect one.</p>
      )}
      {full && <p className="warn small">This month's emails are used up. New ones wait as skipped until next month, or until you connect your own sender.</p>}
      <p className="muted small">Used for sale emails, Ask by email and team invites.</p>

      {!editing && (
        <div className="row-buttons">
          {(own || e.server) && <button className="btn secondary small" disabled={busy} onClick={test}>Send a test email</button>}
          {own ? (
            <>
              <button className="btn secondary small" onClick={startEditing}>Change</button>
              <button className="btn ghost small danger" onClick={disconnect}>Disconnect</button>
            </>
          ) : (
            <button className="btn small" onClick={startEditing}>Connect your own email</button>
          )}
        </div>
      )}

      {editing && (
        <div className="stack connect-form">
          <div className="segmented" role="group" aria-label="Email service">
            <button className={provider === "resend" ? "active" : ""} onClick={() => setProvider("resend")}>Resend</button>
            <button className={provider === "ses" ? "active" : ""} onClick={() => setProvider("ses")}>Amazon SES</button>
          </div>
          <p className="muted small">
            {provider === "resend"
              ? "At resend.com, verify your domain, then create an API key with sending access."
              : "In Amazon SES, verify your domain (and leave the sandbox), then create an IAM user allowed to send email (ses:SendEmail) and an access key for it."}{" "}
            <a href={`${GUIDES}email.md`} target="_blank" rel="noreferrer">Step by step<External /></a>
          </p>
          <label className="field">
            <span>From address <span className="muted">(on your verified domain)</span></span>
            <input type="email" value={form.from} placeholder="hello@your-domain.com" onChange={(ev) => set("from", ev.target.value)} />
          </label>
          {provider === "resend" ? (
            <label className="field">
              <span>Resend API key</span>
              <input type="password" value={form.apiKey} placeholder={own?.provider === "resend" ? "••••••• (saved)" : "re_…"} onChange={(ev) => set("apiKey", ev.target.value)} autoComplete="off" />
            </label>
          ) : (
            <div className="two-col">
              <label className="field">
                <span>Region</span>
                <input value={form.region} placeholder="eu-west-1" onChange={(ev) => set("region", ev.target.value)} />
              </label>
              <span />
              <label className="field">
                <span>Access key ID</span>
                <input value={form.accessKeyId} placeholder={sameSes ? `${own?.accessKeyId} (saved)` : "AKIA…"} onChange={(ev) => set("accessKeyId", ev.target.value)} autoComplete="off" />
              </label>
              <label className="field">
                <span>Secret access key</span>
                <input type="password" value={form.secretAccessKey} placeholder={sameSes ? "••••••• (saved)" : ""} onChange={(ev) => set("secretAccessKey", ev.target.value)} autoComplete="off" />
              </label>
            </div>
          )}
          {own?.provider === provider && <p className="muted small">Leave the key empty to keep the saved one.</p>}
          <div className="row-buttons">
            <button className="btn" disabled={busy || !canSave} onClick={save}>Save</button>
            <button className="btn ghost small" onClick={() => (setEditing(false), setMsg(null))}>Cancel</button>
          </div>
        </div>
      )}
      <Message msg={msg} />
    </section>
  );
}

function StripeCard({ project, info }: { project: Project; info: ConnectionsInfo }) {
  return (
    <section className="card stack">
      <div className="card-title">
        <h2>Stripe</h2>
        {info.stripe.connected ? <Status tone="own">Connected</Status> : <Status tone="off">Not connected</Status>}
      </div>
      <p className="small">Ask buyers for a testimonial a few days after they pay. Laurels only receives a webhook: it never sees your Stripe keys.</p>
      <div>
        <button className="btn secondary small" onClick={() => navigate(`/app/p/${project.id}/sales`)}>{info.stripe.connected ? "Open Sale emails" : "Set up in Sale emails"}</button>
      </div>
    </section>
  );
}

function AiCard() {
  return (
    <section className="card stack">
      <div className="card-title">
        <h2>AI</h2>
        <Status tone="server">Through your AI app</Status>
      </div>
      <p className="small">
        Use Claude, ChatGPT, Cursor or another AI app with the Laurels connector: find quotes, tag and approve testimonials, add praise
        from an email, all on your AI app's own plan. AI features inside Laurels will use your own key; they come later.
      </p>
      <div>
        <button className="btn secondary small" onClick={() => navigate("/app/settings")}>Connect your AI app</button>
      </div>
    </section>
  );
}
