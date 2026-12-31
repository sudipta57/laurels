import { Suspense, useEffect } from "react";
import { ConfirmEmail } from "./ConfirmEmail.tsx";
import { AuthPage, ResetPasswordPage } from "./AuthPage.tsx";
import { authClient, navigate, useConfig, useIsAdmin, useIsPhone, usePath } from "./lib.ts";
import { ACCOUNT_ICON, ADMIN_ICON, Icon, PROJECTS_ICON, SideLink, TabBar, TABS, type Tab } from "./nav.tsx";
import type { AdminTab } from "./AdminPage.tsx";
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
const AdminPage = lazyPage(() => import("./AdminPage.tsx").then((m) => m.AdminPage));
const loading = <div className="center muted">Loading…</div>;

export function App() {
  const { data: session, isPending } = authClient.useSession();
  const config = useConfig();
  const path = usePath();
  const phone = useIsPhone();
  const admin = useIsAdmin(session?.user.id);
  const cleanPath = path.replace(/\/$/, "");
  const adminOnlyRedirect = Boolean(admin) && !cleanPath.startsWith("/app/admin") && cleanPath !== "/app/settings" && cleanPath !== "/app/oauth/consent" && !(cleanPath === "/app" && isOAuthSignIn());
  useEffect(() => {
    if (adminOnlyRedirect) navigate("/app/admin");
  }, [adminOnlyRedirect]);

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

  // Admin accounts run the server and nothing else: no projects of their own (use a separate
  // account for those), so the admin panel is all they see.
  if (admin === null) return <div className="center muted">Loading…</div>;
  if (admin && adminOnlyRedirect) return <div className="center muted">Loading…</div>;

  const match = path.match(/^\/app\/p\/([^/]+)(?:\/(inbox|numbers|wall|share|sales|team|connections|settings))?\/?$/);
  const tab = ((match?.[2] as Tab | undefined) ?? "inbox") satisfies Tab;
  const onSettings = clean === "/app/settings";
  const adminMatch = clean.match(/^\/app\/admin(?:\/(waitlist|accounts|projects|emails|health|launch|activity))?$/);
  const adminTab = adminMatch ? ((adminMatch[1] as AdminTab | undefined) ?? "overview") : null;

  const projectId = match?.[1];
  const guide = projectId && <SetupGuide key={projectId} projectId={projectId} path={path} compact={phone} />;

  return (
    <div className={`shell${phone ? " phone" : ""}${phone && projectId ? " has-tabs" : ""}`}>
      <a className="skip-link" href="#main" onClick={(e) => (e.preventDefault(), document.getElementById("main")?.focus())}>
        Skip to content
      </a>
      {phone ? (
        <header className="topbar">
          <Logo onClick={(e) => (e.preventDefault(), navigate(admin ? "/app/admin" : "/app/"))} />
          <div className="topbar-end">
            {guide}
            {!projectId && admin && (
              <a
                className={`topbar-link${adminTab ? " active" : ""}`}
                href="/app/admin"
                aria-current={adminTab ? "page" : undefined}
                onClick={(e) => (e.preventDefault(), navigate("/app/admin"))}
              >
                <Icon of={ADMIN_ICON} />
                Admin
              </a>
            )}
            {!projectId && (
              <a
                className={`topbar-link${onSettings ? " active" : ""}`}
                href="/app/settings"
                aria-current={onSettings ? "page" : undefined}
                onClick={(e) => (e.preventDefault(), navigate("/app/settings"))}
              >
                <Icon of={ACCOUNT_ICON} />
                Account
              </a>
            )}
          </div>
        </header>
      ) : (
        <aside className="side" aria-label="Menu">
          <Logo onClick={(e) => (e.preventDefault(), navigate(admin ? "/app/admin" : "/app/"))} />
          <nav aria-label="Main">
            {admin ? (
              <SideLink href="/app/admin" active={Boolean(adminTab)} icon={ADMIN_ICON}>
                Admin
              </SideLink>
            ) : (
              <SideLink href="/app/" active={!match && !onSettings} icon={PROJECTS_ICON}>
                Projects
              </SideLink>
            )}
            {match && (
              <>
                <div className="side-label">This project</div>
                {TABS.map((t) => (
                  <SideLink key={t.key} href={`/app/p/${projectId}/${t.key}`} active={tab === t.key} icon={t.icon}>
                    {t.label}
                  </SideLink>
                ))}
              </>
            )}
          </nav>
          {guide}
          <div className="side-foot">
            <SideLink href="/app/settings" active={onSettings} icon={ACCOUNT_ICON}>
              Account
            </SideLink>
            <span className="who" title={session.user.email}>{session.user.email}</span>
            <button className="btn ghost small" onClick={() => authClient.signOut()}>
              Sign out
            </button>
          </div>
        </aside>
      )}
      <main className="content" id="main" tabIndex={-1}>
        {/* Inside a project, its tabs swap below the project's header, which stays put. */}
        <LoadError key={match ? `project:${match[1]}` : path}>
        <Suspense fallback={<p className="muted">Loading…</p>}>
        <div className="page-in">
        {config.emailVerification && !session.user.emailVerified && !inviteToken && !admin && (
          <ConfirmEmail email={session.user.email} callbackURL={path}>
            Confirm your email address to join teams you're invited to and to send Ask by email.
          </ConfirmEmail>
        )}
        {inviteToken ? <InvitePage token={inviteToken} myEmail={session.user.email} /> : adminTab && admin ? <AdminPage tab={adminTab} /> : onSettings ? <SettingsPage config={config} /> : match ? <ProjectPage key={match[1]} id={match[1]!} tab={tab} config={config} /> : <ProjectsPage publicUrl={config.publicUrl} />}
        </div>
        </Suspense>
        </LoadError>
      </main>
      {phone && projectId && <TabBar projectId={projectId} tab={tab} email={session.user.email} />}
    </div>
  );
}
