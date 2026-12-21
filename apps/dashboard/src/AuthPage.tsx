import { useState, type FormEvent } from "react";
import { authClient, type AppConfig } from "./lib.ts";
import { LogoMark } from "./Logo.tsx";

/** Sign in or sign up. `invited` when the visitor opened an invitation link, so they know why. */
export function AuthPage({ config, invited = false, aiApp = false }: { config: AppConfig; invited?: boolean; aiApp?: boolean }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res =
      mode === "signup"
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (res.error) setError(res.error.message ?? "Something went wrong");
  }

  const social = (provider: "github" | "google") =>
    // Come back to the same page, so an invitation link survives the trip.
    authClient.signIn.social({ provider, callbackURL: window.location.href });

  return (
    <div className="auth">
      <div className="auth-card card">
        <div className="auth-logo"><LogoMark size={48} /></div>
        <h1>{aiApp ? "Connect your AI app" : invited ? "You're invited" : mode === "signin" ? "Welcome back" : "Create your account"}</h1>
        {aiApp ? (
          <p className="muted">An AI app wants to use your Laurels account. Sign in first; next you'll see what it can do and choose whether to allow it.</p>
        ) : invited ? (
          <p className="muted">You've been invited to help with a project. Sign in, or create an account, with the email address the invitation went to.</p>
        ) : (
          <p className="muted">Collect testimonials and show them anywhere.</p>
        )}

        {config.providers.length > 0 && (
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
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <button className="btn wide" disabled={busy}>
            {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="muted small center-text">
          {mode === "signin" ? "New here? " : "Already have an account? "}
          <button className="link" onClick={() => (setMode(mode === "signin" ? "signup" : "signin"), setError(null))}>
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}
