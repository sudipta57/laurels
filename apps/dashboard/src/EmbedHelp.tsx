import { useEffect, useState } from "react";
import { GUIDES_URL, iframeCode, SITE_BUILDERS } from "@laurels/shared";
import { CopyField } from "./CopyField.tsx";
import { External } from "./icons.tsx";

/** Remembered, so Collect & share and every widget open on the same builder. */
const KEY = "laurels:site-builder";

function saved(): string {
  try {
    return localStorage.getItem(KEY) ?? "html";
  } catch {
    return "html";
  }
}

/** "Your site builder": short steps and the right code (snippet, iframe code or link) for the chosen builder. */
export function EmbedHelp({ slug, publicUrl, widgetId }: { slug: string; publicUrl: string; widgetId?: string }) {
  const [id, setId] = useState(saved);
  const builder = SITE_BUILDERS.find((b) => b.id === id) ?? SITE_BUILDERS[0]!;
  useEffect(() => {
    try {
      localStorage.setItem(KEY, builder.id);
    } catch {
      // Storage blocked: the choice lasts until reload.
    }
  }, [builder.id]);

  const snippet = `<div data-laurels-wall="${slug}"${widgetId ? ` data-laurels-widget="${widgetId}"` : ""}></div>\n<script src="${publicUrl}/widget.js" async></script>`;
  const link = `${publicUrl}/w/${slug}/embed${widgetId ? `?widget=${encodeURIComponent(widgetId)}` : ""}`;
  const code = builder.code === "script" ? snippet : builder.code === "iframe" ? iframeCode(link) : link;

  return (
    <div className="stack embed-help">
      <label className="field">
        <span>Your site builder</span>
        <select value={builder.id} onChange={(e) => setId(e.target.value)}>
          {SITE_BUILDERS.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </label>
      {builder.plan && <p className="muted small">On {builder.name}, this needs {builder.plan}.</p>}
      {builder.steps.length === 1 ? (
        <p className="builder-steps small">{builder.steps[0]}</p>
      ) : (
        <ol className="builder-steps small">
          {builder.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      <CopyField
        label={builder.code === "link" ? "Link to paste" : builder.code === "iframe" ? "Iframe code to paste" : "Code to paste"}
        value={code}
        multiline={builder.code !== "link"}
      />
      {builder.iframeFallback && <CopyField label="If the wall doesn't show: iframe code" value={iframeCode(link)} multiline />}
      <a className="small" href={GUIDES_URL + builder.guide} target="_blank" rel="noreferrer">
        {builder.id === "html" ? "More ways to embed" : `Full guide for ${builder.name}`}<External />
      </a>
    </div>
  );
}
