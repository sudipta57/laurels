import { useState, type FormEvent } from "react";
import {
  applyMapping,
  detectLinkKind,
  guessMapping,
  IMPORT_FIELDS,
  parseCsv,
  type ImportField,
  type ImportMapping,
} from "@laurels/shared";
import { api, ApiError } from "./lib.ts";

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
};
const MAX_ROWS = 1000;

export function ImportPanel({ projectId, onDone, onClose }: { projectId: string; onDone: () => void; onClose: () => void }) {
  const [mode, setMode] = useState<"link" | "csv">("link");
  return (
    <section className="card import-panel" aria-label="Import testimonials">
      <div className="import-head">
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={mode === "link"} className={mode === "link" ? "active" : ""} onClick={() => setMode("link")}>
            From a link
          </button>
          <button role="tab" aria-selected={mode === "csv"} className={mode === "csv" ? "active" : ""} onClick={() => setMode("csv")}>
            From CSV
          </button>
        </div>
        <button className="btn ghost small" onClick={onClose} aria-label="Close import">✕</button>
      </div>
      {mode === "link" ? <LinkImport projectId={projectId} onDone={onDone} /> : <CsvImport projectId={projectId} onDone={onDone} />}
    </section>
  );
}

function LinkImport({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const [url, setUrl] = useState("");
  const [needsText, setNeedsText] = useState(false);
  const [text, setText] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorRole, setAuthorRole] = useState("");
  const [approve, setApprove] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const kind = detectLinkKind(url);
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
          ...(showText ? { text, authorName, authorRole } : {}),
        },
      });
      setMessage({ ok: true, text: "Imported." });
      setUrl("");
      setText("");
      setAuthorName("");
      setAuthorRole("");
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
    <form className="stack" onSubmit={submit}>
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
            : kind
              ? "We can't read this site automatically, so paste the text below."
              : "X posts are read automatically. For LinkedIn, Product Hunt and others, paste the text too."}
        </span>
      </label>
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
  const [fileName, setFileName] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [approve, setApprove] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    setMessage(null);
    if (!file) return;
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) {
      setMessage({ ok: false, text: "That file has no rows to import." });
      return;
    }
    setFileName(file.name);
    setHeaders(parsed[0]!);
    setRows(parsed.slice(1));
    setMapping(guessMapping(parsed[0]!));
  }

  const ready = mapping && mapping.authorName !== null && mapping.text !== null;
  const preview = mapping ? applyMapping(rows.slice(0, 3), mapping) : [];

  async function submit() {
    if (!mapping) return;
    if (rows.length > MAX_ROWS) {
      setMessage({ ok: false, text: `Please split the file: up to ${MAX_ROWS} rows at a time.` });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await api<{ imported: number; duplicates: number; failed: number }>(`/projects/${projectId}/import/rows`, {
        method: "POST",
        body: { status: approve ? "approved" : "pending", rows: applyMapping(rows, mapping) },
      });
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
    }
  }

  return (
    <div className="stack">
      <label className="field">
        <span>CSV file</span>
        <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
        <span className="muted small">Exports from other testimonial tools work. We match the columns for you.</span>
      </label>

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
              {busy ? "Importing…" : `Import ${rows.length} rows`}
            </button>
            {!ready && <span className="muted small"> Pick the name and testimonial columns first.</span>}
          </div>
        </>
      )}
      {message && <div className={message.ok ? "notice" : "alert"} role="status">{message.text}</div>}
    </div>
  );
}
