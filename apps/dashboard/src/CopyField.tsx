import { useId, useState } from "react";
import { copy } from "./lib.ts";

/** A read-only value with a Copy button. */
export function CopyField({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <span id={id}>{label}</span>
      <div className="copy-row">
        {multiline ? <textarea readOnly value={value} rows={3} aria-labelledby={id} /> : <input readOnly value={value} aria-labelledby={id} />}
        <button
          className="btn secondary small"
          aria-describedby={id}
          onClick={async () => {
            setCopied(await copy(value));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </div>
  );
}
