import { useEffect, useState } from "react";
import { api, authClient, navigate, useTitle } from "./lib.ts";
import { ROLE_HELP } from "./TeamTab.tsx";
import { useSmooth } from "./motion.tsx";
import { ConfirmEmail } from "./ConfirmEmail.tsx";

interface Invite {
  projectId: string;
  projectName: string;
  role: "admin" | "editor" | "viewer";
  email: string;
  matches: boolean;
  /** They must confirm their address before joining. */
  needsVerification?: boolean;
}

/** /app/invite/<token>: join a project someone invited you to. */
export function InvitePage({ token, myEmail }: { token: string; myEmail: string }) {
  const [smooth] = useSmooth();
  const [invite, setInvite] = useState<Invite | null>(null);
  useTitle(invite ? `Join ${invite.projectName}` : "Invitation");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Invite>(`/invites/${encodeURIComponent(token)}`).then(setInvite).catch((e: Error) => setError(e.message));
  }, [token]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ projectId: string }>(`/invites/${encodeURIComponent(token)}/accept`, { method: "POST" });
      navigate(`/app/p/${r.projectId}/inbox`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="center-card">
      <section ref={smooth} className="card stack invite-card">
        {error && !invite && (
          <>
            <h1>Invitation not found</h1>
            <p className="muted">{error}</p>
            <button className="btn secondary" onClick={() => navigate("/app/")}>Go to your projects</button>
          </>
        )}
        {!invite && !error && <p className="muted">Loading…</p>}
        {invite && (
          <>
            <p className="muted small">You're invited to</p>
            <h1>{invite.projectName}</h1>
            <p>
              as <strong>{invite.role === "admin" ? "an admin" : `a ${invite.role}`}</strong>: {ROLE_HELP[invite.role].toLowerCase()}.
            </p>
            {invite.matches && invite.needsVerification ? (
              <ConfirmEmail email={myEmail} callbackURL={`/app/invite/${token}`}>
                To join, confirm that <strong>{myEmail}</strong> is yours.
              </ConfirmEmail>
            ) : invite.matches ? (
              <button className="btn" disabled={busy} onClick={accept}>{busy ? "Joining…" : `Join ${invite.projectName}`}</button>
            ) : (
              <>
                <div className="alert">
                  This invitation is for <strong>{invite.email}</strong>, but you're signed in as <strong>{myEmail}</strong>. Sign in with the invited address to
                  accept it.
                </div>
                <button className="btn secondary" onClick={() => authClient.signOut()}>Sign out</button>
              </>
            )}
            {error && <div className="alert">{error}</div>}
          </>
        )}
      </section>
    </div>
  );
}
