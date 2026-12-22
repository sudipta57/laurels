import { Suspense, useEffect, type ReactNode } from "react";
import { AuthPage, ResetPasswordPage } from "./AuthPage.tsx";
import { authClient, navigate, useConfig, usePath } from "./lib.ts";
import { Logo } from "./Logo.tsx";
import { ProjectsPage } from "./ProjectsPage.tsx";
import { SetupGuide } from "./SetupGuide.tsx";
import { continueAuthorization, isOAuthSignIn } from "./oauthSignIn.ts";
import { LoadError, lazyPage } from "./lazyPage.tsx";

// Each page downloads when it's first opened.
const ProjectPage = lazyPage(() => import("./ProjectPage.tsx").then((m) => m.ProjectPage));
const SettingsPage = lazyPage(() => import("./SettingsPage.tsx").then((m) => m.SettingsPage));
const InvitePage = lazyPage(() => import("./InvitePage.tsx").then((m) => m.InvitePage));
const ConsentPage = lazyPage(() => import("./ConsentPage.tsx").then((m) => m.ConsentPage));
const loading = <div className="center muted">Loading…</div>;

type Tab = "inbox" | "numbers" | "wall" | "share" | "sales" | "team" | "connections" | "settings";

const TABS: { key: Tab; label: string; icon: ReactNode }[] = [
  { key: "inbox", label: "Inbox", icon: <path d="M3 13h4l2 3h6l2-3h4M5 5h14l2 8v6H3v-6z" /> },
  { key: "numbers", label: "Numbers", icon: <path d="M5 20V11M12 20V5M19 20v-6M3 20h18" /> },
  { key: "wall", label: "Wall & widgets", icon: <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" /> },
  { key: "share", label: "Collect & share", icon: <path d="M15 8a3 3 0 1 0-3-3M9 15a3 3 0 1 0 3 3M18 16a3 3 0 1 0 0-6M6 12a3 3 0 1 0 0 6M8.6 13.5l6.8 3M15.4 7.5l-6.8 3" /> },
  { key: "sales", label: "Sale emails", icon: <path d="M3 6h18v12H3zM3 7l9 6 9-6" /> },
  { key: "team", label: "Team", icon: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18.5 14.5A6.5 6.5 0 0 1 21.5 20" /> },
  { key: "connections", label: "Connections", icon: <path d="M9 3v4M15 3v4M7 7h10v3a5 5 0 0 1-10 0zM12 15v6" /> },
  { key: "settings", label: "Settings", icon: <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /> },
];

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function SideLink({ href, active, icon, children }: { href: string; active: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      className={`side-link${active ? " active" : ""}`}
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={(e) => (e.preventDefault(), navigate(href))}
    >
      <Icon>{icon}</Icon>
      {children}
    </a>
  );
}

export function App() {
  const { data: session, isPending } = authClient.useSession();
  const config = useConfig();
  const path = usePath();

  // Signed in from a "?signup" link: drop it, so signing out later shows the sign-in form.
  useEffect(() => {
    if (session && new URLSearchParams(window.location.search).has("signup")) window.history.replaceState(null, "", window.location.pathname);
  }, [session]);

  const clean = path.replace(/\/$/, "");
  const inviteToken = clean.match(/^\/app\/invite\/([A-Za-z0-9_-]+)$/)?.[1];

  const oauthSignIn = clean === "/app" && isOAuthSignIn();
  const onConsent = clean === "/app/oauth/consent";

  if (clean === "/app/reset-password") return <ResetPasswordPage />;
  if (isPending || !config) return <div className="center muted">Loading…</div>;
  if (!session) return <AuthPage config={config} invited={Boolean(inviteToken)} aiApp={oauthSignIn || onConsent} />;
  // An AI app sent them to sign in, and now they are: carry on to its consent page.
  if (oauthSignIn) {
    continueAuthorization();
    return <div className="center muted">Loading…</div>;
  }
  if (onConsent)
    return (
      <LoadError>
        <Suspense fallback={loading}>
          <ConsentPage myEmail={session.user.email} />
        </Suspense>
      </LoadError>
    );

  const match = path.match(/^\/app\/p\/([^/]+)(?:\/(inbox|numbers|wall|share|sales|team|connections|settings))?\/?$/);
  const tab = ((match?.[2] as Tab | undefined) ?? "inbox") satisfies Tab;
  const onSettings = clean === "/app/settings";

  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(e) => (e.preventDefault(), document.getElementById("main")?.focus())}>
        Skip to content
      </a>
      <aside className="side">
        <Logo onClick={(e) => (e.preventDefault(), navigate("/app/"))} />
        <nav aria-label="Main">
          <SideLink href="/app/" active={!match && !onSettings} icon={<path d="M3 7h7l2 2h9v10H3z" />}>
            Projects
          </SideLink>
          {match && (
            <>
              <div className="side-label">This project</div>
              {TABS.map((t) => (
                <SideLink key={t.key} href={`/app/p/${match[1]}/${t.key}`} active={tab === t.key} icon={t.icon}>
                  {t.label}
                </SideLink>
              ))}
            </>
          )}
        </nav>
        {match && <SetupGuide key={match[1]} projectId={match[1]!} path={path} />}
        <div className="side-foot">
          <SideLink href="/app/settings" active={onSettings} icon={<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />}>
            Account
          </SideLink>
          <span className="who" title={session.user.email}>{session.user.email}</span>
          <button className="btn ghost small" onClick={() => authClient.signOut()}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="content" id="main" tabIndex={-1}>
        <LoadError key={path}>
        <Suspense fallback={<p className="muted">Loading…</p>}>
        {inviteToken ? <InvitePage token={inviteToken} myEmail={session.user.email} /> : onSettings ? <SettingsPage config={config} /> : match ? <ProjectPage key={match[1]} id={match[1]!} tab={tab} config={config} /> : <ProjectsPage publicUrl={config.publicUrl} />}
        </Suspense>
        </LoadError>
      </main>
    </div>
  );
}
