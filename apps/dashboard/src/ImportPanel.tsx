import { useState, type FormEvent } from "react";
import {
  applyMapping,
  detectExport,
  ASK_FIRST,
  decodeCsvBytes,
  detectLinkKind,
  GOOGLE_PLAY_REVIEWER,
  googlePlayRows,
  isGooglePlayReviews,
  reviewSiteFor,
  guessMapping,
  IMPORT_FIELDS,
  oldToolVideoColumns,
  parseCsv,
  SWITCH_SOURCES,
  type ImportField,
  type ImportMapping,
  type SwitchSource,
} from "@laurels/shared";
import { api, ApiError } from "./lib.ts";
import { X } from "lucide-react";
import { useSmooth } from "./motion.tsx";

const FIELD_LABELS: Record<ImportField, string> = {
  authorName: "Name",
  authorEmail: "Email (private)",
  authorRole: "Role",
  authorCompany: "Company",
  authorAvatarUrl: "Photo URL",
  text: "Testimonial",
  rating: "Rating",
  videoUrl: "Video URL",
  sourceUrl: "Source link",
  createdAt: "Date",
  tags: "Tags",
  consent: "Consent to share",
};
/** Rows sent per request (the server takes up to 1,000). */
const BATCH = 500;
const MAX_ROWS = 20_000;

export function ImportPanel({ projectId, onDone, onClose }: { projectId: string; onDone: () => void; onClose: () => void }) {
  const [smooth] = useSmooth();
  const [mode, setMode] = useState<"link" | "csv" | "appstore">("link");
  return (
    <section ref={smooth} className="card import-panel" aria-label="Import testimonials">
      <div className="import-head">
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={mode === "link"} className={mode === "link" ? "active" : ""} onClick={() => setMode("link")}>
            From a link
          </button>
          <button role="tab" aria-selected={mode === "csv"} className={mode === "csv" ? "active" : ""} onClick={() => setMode("csv")}>
            From CSV
          </button>
          <button role="tab" aria-selected={mode === "appstore"} className={mode === "appstore" ? "active" : ""} onClick={() => setMode("appstore")}>
            App Store
          </button>
        </div>
        <button className="btn ghost small" onClick={onClose} aria-label="Close import"><X size={18} aria-hidden="true" /></button>
      </div>
      {mode === "link" ? (
        <LinkImport projectId={projectId} onDone={onDone} onSwitch={(to) => setMode(to === "appstore" ? "appstore" : "csv")} />
      ) : mode === "csv" ? (
        <CsvImport projectId={projectId} onDone={onDone} />
      ) : (
        <AppStoreImport projectId={projectId} onDone={onDone} />
      )}
    </section>
  );
}

function LinkImport({ projectId, onDone, onSwitch }: { projectId: string; onDone: () => void; onSwitch?: (to: "appstore" | "googleplay") => void }) {
  const [smooth] = useSmooth();
  const [url, setUrl] = useState("");
  const [needsText, setNeedsText] = useState(false);
  const [text, setText] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorRole, setAuthorRole] = useState("");
  const [authorCompany, setAuthorCompany] = useState("");
  const [rating, setRating] = useState("");
  const [date, setDate] = useState("");
  const [approve, setApprove] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const kind = detectLinkKind(url);
  const site = reviewSiteFor(url);
  const showText = needsText || (kind !== null && kind !== "x");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api(`/projects/${projectId}/import/link`, {
        method: "POST",
        body: {
          url,
          status: approve ? "approved" : "pending",
          ...(showText ? { text, authorName, authorRole, authorCompany, ...(rating ? { rating: Number(rating) } : {}), ...(date ? { date } : {}) } : {}),
        },
      });
      setMessage({ ok: true, text: "Imported." });
      setUrl("");
      setText("");
      setAuthorName("");
      setAuthorRole("");
      setAuthorCompany("");
      setRating("");
      setDate("");
      setNeedsText(false);
      onDone();
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 422) setNeedsText(true);
      setMessage({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={smooth} className="stack" onSubmit={submit}>
      <label className="field">
        <span>Link to the post or review</span>
        <input
          type="url"
          required
          value={url}
          placeholder="https://x.com/someone/status/…"
          onChange={(e) => (setUrl(e.target.value), setNeedsText(false), setMessage(null))}
        />
        <span className="muted small">
          {kind === "x"
            ? "We'll read the post automatically."
            : site
              ? `From ${site.name}. ${site.rule}`
              : kind
                ? "We can't read this site automatically, so paste the text below."
                : "X posts are read automatically. For G2, Capterra, Trustpilot, Google, LinkedIn and others, paste the text too."}
        </span>
      </label>
      {site?.instead && onSwitch && (
        <div>
          <button type="button" className="btn secondary small" onClick={() => onSwitch(site.instead!)}>
            {site.instead === "appstore" ? "Import all your App Store reviews" : "Import your Google Play reviews file"}
          </button>
        </div>
      )}
      {showText && (
        <>
          <label className="field">
            <span>Testimonial text</span>
            <textarea required rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="two-col">
            <label className="field">
              <span>Author name</span>
              <input required value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            </label>
            <label className="field">
              <span>Role <span className="muted">(optional)</span></span>
              <input value={authorRole} onChange={(e) => setAuthorRole(e.target.value)} />
            </label>
          </div>
          <div className="two-col">
            <label className="field">
              <span>Company <span className="muted">(optional)</span></span>
              <input value={authorCompany} onChange={(e) => setAuthorCompany(e.target.value)} />
            </label>
            <label className="field">
              <span>Stars <span className="muted">(optional)</span></span>
              <select value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="">None</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>{n === 1 ? "1 star" : `${n} stars`}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Date written <span className="muted">(optional)</span></span>
            <input type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} />
          </label>
          <p className="muted small">{ASK_FIRST}</p>
        </>
      )}
      <label className="check">
        <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} /> Approve right away
      </label>
      {message && <div className={message.ok ? "notice" : "alert"} role="status">{message.text}</div>}
      <div>
        <button className="btn" disabled={busy}>{busy ? "Importing…" : "Import"}</button>
      </div>
    </form>
  );
}

function CsvImport({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const [smooth] = useSmooth();
  const [fileName, setFileName] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [approve, setApprove] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  /** Set when the file is another tool's export. */
  const [from, setFrom] = useState<{ source: SwitchSource; videos: number } | null>(null);
  /** Google Play's reviews report: no column matching, just the lowest rating to bring in. */
  const [play, setPlay] = useState(false);
  const [minRating, setMinRating] = useState(4);

  async function onFile(file: File | undefined) {
    setMessage(null);
    if (!file) return;
    // Read the bytes ourselves: Google Play's reports are UTF-16.
    const parsed = parseCsv(decodeCsvBytes(new Uint8Array(await file.arrayBuffer())));
    if (parsed.length < 2) {
      setMessage({ ok: false, text: "That file has no rows to import." });
      return;
    }
    const head = parsed[0]!;
    const body = parsed.slice(1);
    setFileName(file.name);
    setHeaders(head);
    setRows(body);
    if (isGooglePlayReviews(head)) {
      setPlay(true);
      setFrom(null);
      setMapping(null);
      return;
    }
    setPlay(false);
    const guessed = guessMapping(head);
    const source = detectExport(head);
    if (source) {
      // The old tool's video links stop working, so they never come over; count them instead.
      const cols = oldToolVideoColumns(head, source);
      guessed.videoUrl = null;
      setFrom({ source, videos: body.filter((r) => cols.some((c) => r[c]?.trim())).length });
    } else {
      setFrom(null);
    }
    setFileName(file.name);
    setHeaders(head);
    setRows(body);
    setMapping(guessed);
  }

  const ready = mapping && mapping.authorName !== null && mapping.text !== null;
  const preview = mapping ? applyMapping(rows.slice(0, 3), mapping) : [];

  async function submit() {
    if (!mapping && !play) return;
    if (rows.length > MAX_ROWS) {
      setMessage({ ok: false, text: `Please split the file: up to ${MAX_ROWS.toLocaleString()} rows at a time.` });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      // Big exports go in batches; already-imported rows are skipped as duplicates, so a retry is safe.
      const all = play ? googlePlayRows(headers, rows, minRating).rows : applyMapping(rows, mapping!);
      const res = { imported: 0, duplicates: 0, failed: 0 };
      for (let i = 0; i < all.length; i += BATCH) {
        if (all.length > BATCH) setProgress(`Importing ${Math.min(i + BATCH, all.length).toLocaleString()} of ${all.length.toLocaleString()}…`);
        const part = await api<{ imported: number; duplicates: number; failed: number }>(`/projects/${projectId}/import/rows`, {
          method: "POST",
          body: { status: approve ? "approved" : "pending", rows: all.slice(i, i + BATCH), ...(play ? { source: "googleplay" } : {}) },
        });
        res.imported += part.imported;
        res.duplicates += part.duplicates;
        res.failed += part.failed;
      }
      const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
      const parts = [`Imported ${n(res.imported, "testimonial")}.`];
      if (res.duplicates) parts.push(`Skipped ${res.duplicates} already in your inbox.`);
      if (res.failed) parts.push(`${n(res.failed, "row")} had no name or text.`);
      setMessage({ ok: true, text: parts.join(" ") });
      onDone();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <div ref={smooth} className="stack">
      <details className="switch-guide">
        <summary>Switching from Senja or Testimonial.to?</summary>
        <div className="stack small">
          <p>Export your testimonials there, then choose the file below.</p>
          <ul>
            <li>
              <strong>Senja:</strong> open Proof, press the ⋯ next to “Invite a customer”, then <em>Export all to CSV</em>.
            </li>
            <li>
              <strong>Testimonial.to:</strong> open your space, then <em>Options</em> in the right sidebar, then <em>Export to CSV</em>.
            </li>
          </ul>
          <p className="muted">
            Names, words, ratings, dates, roles, companies, photos and tags come over. Videos don't: download them from the old tool before you close
            your account. Photos stay linked to the old tool, so they turn into initials once that account is gone. People who didn't agree to be
            shown come in hidden. Imported testimonials don't count toward your stars in Google.
          </p>
        </div>
      </details>
      <details className="switch-guide">
        <summary>Your app's reviews from Google Play</summary>
        <div className="stack small">
          <p>
            In Play Console, open <em>Download reports</em>, then <em>Reviews</em>, pick a month and download its file. Then choose it below.
            Each month comes as its own file.
          </p>
          <p className="muted">Google's file doesn't include reviewers' names, so they show as “{GOOGLE_PLAY_REVIEWER}”.</p>
        </div>
      </details>
      <label className="field">
        <span>CSV file</span>
        <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
        <span className="muted small">Exports from other testimonial tools work. We match the columns for you.</span>
      </label>
      {from && (
        <div className="notice" role="status">
          This looks like a {SWITCH_SOURCES[from.source].name} export.
          {from.videos > 0 &&
            ` ${from.videos} testimonial${from.videos === 1 ? " has a video" : "s have videos"}: videos don't come over, so download them from ${SWITCH_SOURCES[from.source].name} first. Their words still come over.`}
          {mapping?.consent !== null && " Anyone who didn't agree to be shown comes in hidden, tagged “no consent”."}
        </div>
      )}

      {play && (
        <PlayReviews
          fileName={fileName}
          count={googlePlayRows(headers, rows, minRating).rows.length}
          total={rows.length}
          minRating={minRating}
          setMinRating={setMinRating}
          approve={approve}
          setApprove={setApprove}
          busy={busy}
          progress={progress}
          onImport={submit}
        />
      )}
      {mapping && (
        <>
          <p className="small">
            <strong>{fileName}</strong>: {rows.length} rows. Check the columns:
          </p>
          <div className="mapping">
            {IMPORT_FIELDS.map((f) => (
              <label key={f} className="field">
                <span>
                  {FIELD_LABELS[f]}
                  {(f === "authorName" || f === "text") && <span className="muted"> (required)</span>}
                </span>
                <select
                  value={mapping[f] ?? ""}
                  onChange={(e) => setMapping({ ...mapping, [f]: e.target.value === "" ? null : Number(e.target.value) })}
                >
                  <option value="">Not in file</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{h || `Column ${i + 1}`}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {preview.length > 0 && (
            <div className="preview-rows">
              <span className="muted small">Preview</span>
              {preview.map((r, i) => (
                <div key={i} className="preview-row small">
                  <strong>{r.authorName ?? "No name"}</strong>
                  {r.authorRole && <span className="muted"> · {r.authorRole}</span>}
                  <div>{r.text ?? <span className="muted">No text</span>}</div>
                </div>
              ))}
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} /> Approve right away
          </label>
          <div>
            <button className="btn" disabled={!ready || busy} onClick={submit}>
              {busy ? (progress ?? "Importing…") : `Import ${rows.length.toLocaleString()} rows`}
            </button>
            {!ready && <span className="muted small"> Pick the name and testimonial columns first.</span>}
          </div>
        </>
      )}
      {message && <div className={message.ok ? "notice" : "alert"} role="status">{message.text}</div>}
    </div>
  );
}

/** The lowest number of stars to bring in. */
function MinRating({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      <span>Bring in reviews with at least</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {[5, 4, 3, 2, 1].map((n) => (
          <option key={n} value={n}>{n === 1 ? "1 star (all)" : `${n} stars and up`}</option>
        ))}
      </select>
    </label>
  );
}

function PlayReviews(p: {
  fileName: string | null;
  count: number;
  total: number;
  minRating: number;
  setMinRating: (n: number) => void;
  approve: boolean;
  setApprove: (v: boolean) => void;
  busy: boolean;
  progress: string | null;
  onImport: () => void;
}) {
  const [smooth] = useSmooth();
  return (
    <div ref={smooth} className="stack">
      <div className="notice" role="status">
        <strong>{p.fileName}</strong> is a Google Play reviews file with {p.total.toLocaleString()} reviews. Reviews without words are left out,
        and reviewers show as “{GOOGLE_PLAY_REVIEWER}” because Google's file has no names.
      </div>
      <MinRating value={p.minRating} onChange={p.setMinRating} />
      <label className="check">
        <input type="checkbox" checked={p.approve} onChange={(e) => p.setApprove(e.target.checked)} /> Approve right away
      </label>
      <div>
        <button className="btn" disabled={p.busy || p.count === 0} onClick={p.onImport}>
          {p.busy ? (p.progress ?? "Importing…") : `Import ${p.count.toLocaleString()} review${p.count === 1 ? "" : "s"}`}
        </button>
      </div>
    </div>
  );
}

/** Your own app's App Store reviews, read with your App Store Connect key (used once, not kept). */
function AppStoreImport({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const [smooth] = useSmooth();
  const [app, setApp] = useState("");
  const [issuerId, setIssuerId] = useState("");
  const [keyId, setKeyId] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [minRating, setMinRating] = useState(4);
  const [approve, setApprove] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ imported: number; duplicates: number; found: number; skipped: number }>(`/projects/${projectId}/import/appstore`, {
        method: "POST",
        body: { app, issuerId: issuerId || undefined, keyId, privateKey, minRating, status: approve ? "approved" : "pending" },
      });
      const parts = [`Found ${r.found} review${r.found === 1 ? "" : "s"}; imported ${r.imported}.`];
      if (r.duplicates) parts.push(`${r.duplicates} were already in your inbox.`);
      if (r.skipped) parts.push(`${r.skipped} had fewer stars than you asked for, or no words.`);
      setMessage({ ok: true, text: parts.join(" ") });
      setPrivateKey("");
      onDone();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={smooth} className="stack" onSubmit={submit}>
      <p className="small">
        Bring in your own app's reviews from Apple, newest first (up to 1,000). In App Store Connect, open <em>Users and Access</em>, then{" "}
        <em>Integrations</em>, and make an API key that can see your app's reviews. Download its <code>.p8</code> file.
      </p>
      <label className="field">
        <span>Your app's App Store link or Apple ID</span>
        <input required value={app} placeholder="https://apps.apple.com/app/id1234567890" onChange={(e) => setApp(e.target.value)} />
      </label>
      <div className="two-col">
        <label className="field">
          <span>Issuer ID <span className="muted">(team keys)</span></span>
          <input value={issuerId} onChange={(e) => setIssuerId(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <label className="field">
          <span>Key ID</span>
          <input required value={keyId} onChange={(e) => setKeyId(e.target.value.trim())} autoComplete="off" spellCheck={false} />
        </label>
      </div>
      <label className="field">
        <span>The .p8 key</span>
        <input type="file" accept=".p8" onChange={async (e) => setPrivateKey((await e.target.files?.[0]?.text()) ?? "")} />
        <textarea
          rows={3}
          required
          value={privateKey}
          placeholder="Or paste it: -----BEGIN PRIVATE KEY----- …"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setPrivateKey(e.target.value)}
        />
        <span className="muted small">Laurels uses the key for this import only and doesn't keep it.</span>
      </label>
      <MinRating value={minRating} onChange={setMinRating} />
      <label className="check">
        <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} /> Approve right away
      </label>
      <p className="muted small">{ASK_FIRST}</p>
      {message && <div className={message.ok ? "notice" : "alert"} role="status">{message.text}</div>}
      <div>
        <button className="btn" disabled={busy}>{busy ? "Asking Apple…" : "Import reviews"}</button>
      </div>
    </form>
  );
}
