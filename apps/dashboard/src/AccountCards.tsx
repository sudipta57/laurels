import { useEffect, useState, type FormEvent } from "react";
import { api, authClient, type Project } from "./lib.ts";
import { useSmooth } from "./motion.tsx";

/** Whether this account signs in with a password (some only use GitHub or Google). */
function useHasPassword(): boolean | null {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    authClient
      .listAccounts()
      .then((res) => setHas(Boolean(res.data?.some((a) => a.providerId === "credential"))))
      .catch(() => setHas(false));
  }, []);
  return has;
}

/** Name, email and password. */
export function ProfileCard() {
  const [smooth] = useSmooth();
  const { data: session } = authClient.useSession();
  const hasPassword = useHasPassword();
  const [name, setName] = useState(session?.user.name ?? "");
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setName(session?.user.name ?? ""), [session?.user.name]);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    const res = await authClient.updateUser({ name: name.trim() });
    setNameMsg(res.error ? { ok: false, text: res.error.message ?? "Couldn't save the name." } : { ok: true, text: "Saved." });
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setBusy(false);
    if (res.error) {
      setPwMsg({ ok: false, text: res.error.code === "INVALID_PASSWORD" ? "Your current password isn't right." : (res.error.message ?? "Couldn't change the password.") });
      return;
    }
    setCurrent("");
    setNext("");
    setPwMsg({ ok: true, text: "Password changed. Any other devices were signed out." });
  }

  return (
    <section ref={smooth} className="card stack">
      <h2>Your account</h2>
      <form className="inline-form" onSubmit={saveName}>
        <label className="field grow">
          <span>Name</span>
          <input value={name} required maxLength={80} autoComplete="name" onChange={(e) => (setName(e.target.value), setNameMsg(null))} />
        </label>
        <button className="btn secondary" disabled={!name.trim() || name.trim() === session?.user.name}>Save</button>
      </form>
      {nameMsg && <p className={`small ${nameMsg.ok ? "ok-text" : "error-text"}`} role="status">{nameMsg.text}</p>}
      <div className="field">
        <span>Email</span>
        <p className="account-email">{session?.user.email}</p>
      </div>

      {hasPassword === false && <p className="muted small">You sign in with GitHub or Google, so there's no Laurels password to change.</p>}
      {hasPassword && (
        <form className="stack" onSubmit={changePassword}>
          <h3>Change password</h3>
          <div className="two-col">
            <label className="field">
              <span>Current password</span>
              <input type="password" value={current} required autoComplete="current-password" onChange={(e) => (setCurrent(e.target.value), setPwMsg(null))} />
            </label>
            <label className="field">
              <span>New password</span>
              <input type="password" value={next} required minLength={8} autoComplete="new-password" onChange={(e) => (setNext(e.target.value), setPwMsg(null))} />
            </label>
          </div>
          {pwMsg && <p className={`small ${pwMsg.ok ? "ok-text" : "error-text"}`} role="status">{pwMsg.text}</p>}
          <div><button className="btn secondary" disabled={busy}>{busy ? "Changing…" : "Change password"}</button></div>
        </form>
      )}
    </section>
  );
}

/** Deleting the account, with everything it owns. */
export function DeleteAccountCard() {
  const [smooth] = useSmooth();
  const hasPassword = useHasPassword();
  const [owned, setOwned] = useState<Project[] | null>(null);
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Project[]>("/projects").then((ps) => setOwned(ps.filter((p) => p.role === "owner"))).catch(() => setOwned([]));
  }, []);

  async function remove(e: FormEvent) {
    e.preventDefault();
    if (!window.confirm("Delete your account and everything listed here? This can't be undone.")) return;
    setBusy(true);
    setError(null);
    const res = await authClient.deleteUser(hasPassword ? { password } : {});
    setBusy(false);
    if (res.error) {
      setError(
        res.error.code === "INVALID_PASSWORD"
          ? "That password isn't right."
          : res.error.code === "SESSION_EXPIRED"
            ? "For safety, sign out and back in, then try again."
            : (res.error.message ?? "Couldn't delete the account."),
      );
      return;
    }
    window.location.href = "/";
  }

  const ready = hasPassword ? password.length > 0 : typed.trim().toLowerCase() === "delete";

  return (
    <section ref={smooth} className="card stack danger-zone">
      <h2>Delete your account</h2>
      <p className="small">This deletes, for good:</p>
      <ul className="small">
        <li>
          {owned === null
            ? "The projects you own"
            : owned.length === 0
              ? "No projects: you don't own any"
              : `${owned.length === 1 ? "Your project" : `Your ${owned.length} projects`} (${owned.map((p) => p.name).join(", ")}), with every testimonial, uploaded photo and video, form, wall and setting, for everyone on ${owned.length === 1 ? "its team" : "their teams"}`}
        </li>
        <li>Your API keys and connected AI apps</li>
        <li>Your place on teams you joined (those projects stay)</li>
      </ul>
      <p className="muted small">Want to keep your testimonials? Download them first from each project's Collect &amp; share page.</p>
      <form className="stack" onSubmit={remove}>
        {hasPassword ? (
          <label className="field">
            <span>Your password, to confirm</span>
            <input type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
          </label>
        ) : (
          <label className="field">
            <span>Type “delete” to confirm</span>
            <input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </label>
        )}
        {error && <div className="alert" role="alert">{error}</div>}
        <div><button className="btn danger-solid" disabled={!ready || busy}>{busy ? "Deleting…" : "Delete my account"}</button></div>
      </form>
    </section>
  );
}
