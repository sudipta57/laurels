import { useState, type FormEvent } from "react";
import { authClient, useTitle, type AppConfig } from "./lib.ts";
import { LogoMark } from "./Logo.tsx";
import { useSmooth } from "./motion.tsx";

type Mode = "signin" | "signup" | "forgot";

/** Links from the home page ask for sign-up with ?signup. */
const startMode = (): Mode => (new URLSearchParams(window.location.search).has("signup") ? "signup" : "signin");

const EXPIRED = "This reset link was already used, or it's more than an hour old. Ask for a new one from the sign-in page.";

/** Plain words for the sign-in library's error codes. */
function friendly(code: string | undefined, message: string | undefined): string {
  if (code?.startsWith("USER_ALREADY_EXISTS")) return "There's already an account with this email.";
  if (code === "INVALID_EMAIL_OR_PASSWORD") return "That email and password don't match.";
  if (code === "PASSWORD_TOO_SHORT") return "Use at least 8 characters for the password.";
  if (code === "INVALID_EMAIL") return "That doesn't look like an email address.";
  if (code === "INVALID_TOKEN") return EXPIRED;
  return message ?? "Something went wrong. Please try again.";
}

/** Sign in, sign up, or ask for a password reset link. `invited` when the visitor opened an invitation link, so they know why. */
export function AuthPage({ config, invited = false, aiApp = false }: { config: AppConfig; invited?: boolean; aiApp?: boolean }) {
  const [smooth] = useSmooth();
  // Before launch there's no sign-up: the page is for whoever runs the server.
  // Before launch, sign-up is for people invited from the waitlist: their email's link opens it.
  const [mode, setMode] = useState<Mode>(startMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ text: string; exists?: boolean } | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchTo(next: Mode) {
    setMode(next);
    setError(null);
    setSentTo(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (mode === "forgot") {
      const res = await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/app/reset-password` });
      setBusy(false);
      if (res.error) setError({ text: friendly(res.error.code, res.error.message) });
      else setSentTo(email);
      return;
    }
    const res =
      mode === "signup"
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (res.error) setError({ text: friendly(res.error.code, res.error.message), exists: res.error.code?.startsWith("USER_ALREADY_EXISTS") });
  }

  const social = (provider: "github" | "google") =>
    // Come back to the same page, so an invitation link survives the trip.
    authClient.signIn.social({ provider, callbackURL: window.location.href });

  const title = aiApp ? "Connect your AI app" : invited ? "You're invited" : { signin: "Welcome back", signup: "Create your account", forgot: "Reset your password" }[mode];
  useTitle(mode === "signin" && !aiApp && !invited ? "Sign in" : title);

  return (
    <main className="auth">
      <div ref={smooth} className="auth-card card">
        <a className="auth-logo" href="/" aria-label="Laurels home"><LogoMark size={48} /></a>
        <h1>{title}</h1>
        {aiApp ? (
          <p className="muted">An AI app wants to use your Laurels account. Sign in first; next you'll see what it can do and choose whether to allow it.</p>
        ) : invited ? (
          <p className="muted">You've been invited to help with a project. Sign in, or create an account, with the email address the invitation went to.</p>
        ) : mode === "forgot" ? (
          <p className="muted">
            {config.passwordReset
              ? "Enter your account's email and we'll send you a link to choose a new password."
              : "This Laurels server can't send email, so passwords can't be reset by email here. Ask the person who runs it for help."}
          </p>
        ) : mode === "signup" ? (
          <p className="muted">Free, with no limit on testimonials. Takes a minute.</p>
        ) : (
          <p className="muted">Collect testimonials and show them anywhere.</p>
        )}

        {mode !== "forgot" && config.providers.length > 0 && (
          <div className="stack">
            {config.providers.includes("github") && (
              <button className="btn secondary wide" onClick={() => social("github")}>Continue with GitHub</button>
            )}
            {config.providers.includes("google") && (
              <button className="btn secondary wide" onClick={() => social("google")}>Continue with Google</button>
            )}
            <div className="divider"><span>or</span></div>
          </div>
        )}

        {mode === "forgot" && sentTo ? (
          <div className="notice" role="status">
            If there's an account for <strong>{sentTo}</strong>, a link is on its way. It works for one hour; check your spam folder if it doesn't arrive.
          </div>
        ) : mode === "forgot" && !config.passwordReset ? null : (
          <form onSubmit={submit} className="stack">
            {mode === "signup" && (
              <label className="field">
                <span>Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </label>
            {mode !== "forgot" && (
              <div className="field">
                <span className="field-label-row">
                  <label htmlFor="auth-password">Password</label>
                  {mode === "signin" && (
                    <button type="button" className="link small" onClick={() => switchTo("forgot")}>Forgot password?</button>
                  )}
                </span>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                />
                {mode === "signup" && <span className="muted small">At least 8 characters.</span>}
              </div>
            )}
            {error && (
              <div className="alert" role="alert">
                {error.text}
                {error.exists && (
                  <> <button type="button" className="link" onClick={() => switchTo("signin")}>Sign in instead</button></>
                )}
              </div>
            )}
            <button className="btn wide" disabled={busy}>
              {busy ? "Please wait…" : { signin: "Sign in", signup: "Create account", forgot: "Send the link" }[mode]}
            </button>
            {mode === "signup" && config.legal && (
              <p className="muted small center-text">
                By creating an account you agree to the <a href="/terms" target="_blank" rel="noopener">terms</a> and <a href="/privacy" target="_blank" rel="noopener">privacy page</a>.
              </p>
            )}
          </form>
        )}

        <p className="muted small center-text">
          {mode === "signin" && config.waitlist ? (
            <>
              Laurels isn't open yet. <a href="/#waitlist">Join the waitlist</a>, or if you've been invited,{" "}
              <button className="link" onClick={() => switchTo("signup")}>make your account</button>.
            </>
          ) : mode === "signup" && config.waitlist ? (
            <>Only for addresses invited from the waitlist. Already have an account? <button className="link" onClick={() => switchTo("signin")}>Sign in</button></>
          ) : mode === "signin" ? (
            <>New here? <button className="link" onClick={() => switchTo("signup")}>Create an account</button></>
          ) : mode === "signup" ? (
            <>Already have an account? <button className="link" onClick={() => switchTo("signin")}>Sign in</button></>
          ) : (
            <button className="link" onClick={() => switchTo("signin")}>Back to sign in</button>
          )}
        </p>
      </div>
    </main>
  );
}

/** Where the emailed reset link lands: choose a new password. */
export function ResetPasswordPage() {
  const q = new URLSearchParams(window.location.search);
  const token = q.get("token");
  const usable = Boolean(token) && !q.get("error");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(usable ? null : EXPIRED);
  const [done, setDone] = useState(false);
  const title = done ? "Password changed" : usable ? "Choose a new password" : "Link expired";
  useTitle(title);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const res = await authClient.resetPassword({ newPassword: password, token: token! });
    setBusy(false);
    if (res.error) setError(friendly(res.error.code, res.error.message));
    else setDone(true);
  }

  return (
    <main className="auth">
      <div className="auth-card card">
        <a className="auth-logo" href="/" aria-label="Laurels home"><LogoMark size={48} /></a>
        <h1>{title}</h1>
        {done ? (
          <>
            <p className="muted">You're signed out everywhere, your API keys are deleted and AI apps are disconnected. Sign in with your new password, then make new keys or reconnect apps if you need them.</p>
            <a className="btn wide" href="/app/">Sign in</a>
          </>
        ) : usable ? (
          <form onSubmit={submit} className="stack">
            <label className="field">
              <span>New password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
              <span className="muted small">At least 8 characters.</span>
            </label>
            <label className="field">
              <span>New password again</span>
              <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} required minLength={8} autoComplete="new-password" />
            </label>
            {error && <div className="alert" role="alert">{error}</div>}
            <button className="btn wide" disabled={busy}>{busy ? "Please wait…" : "Change password"}</button>
          </form>
        ) : (
          <>
            {error && <div className="alert" role="alert">{error}</div>}
            <a className="btn wide" href="/app/">Back to sign in</a>
          </>
        )}
      </div>
    </main>
  );
}
