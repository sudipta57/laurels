import { useState, type ReactNode } from "react";
import { authClient } from "./lib.ts";

/** Asks someone to confirm their address, with a button that emails them the link. */
export function ConfirmEmail({ email, callbackURL, children }: { email: string; callbackURL: string; children: ReactNode }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  async function send() {
    setState("sending");
    const res = await authClient.sendVerificationEmail({ email, callbackURL });
    setState(res.error ? "failed" : "sent");
  }

  return (
    <div className="confirm-email" role="status">
      <span>
        {state === "sent" ? (
          <>
            We sent a link to <strong>{email}</strong>. Open it, and you'll come back here.
          </>
        ) : (
          children
        )}
        {state === "failed" && " That didn't send. Try again in a minute."}
      </span>
      {state !== "sent" && (
        <button className="btn small" disabled={state === "sending"} onClick={send}>
          {state === "sending" ? "Sending…" : "Email me a link"}
        </button>
      )}
    </div>
  );
}
