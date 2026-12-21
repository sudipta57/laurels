import { useState } from "react";
import { copy } from "./lib.ts";

/** A read-only value with a Copy button. */
export function CopyField({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="field">
      <span>{label}</span>
      <div className="copy-row">
        {multiline ? <textarea readOnly value={value} rows={3} /> : <input readOnly value={value} />}
        <button
          className="btn secondary small"
          onClick={async () => {
            setCopied(await copy(value));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
