import { AuthPage } from "./AuthPage.tsx";
import { authClient, navigate, useConfig, usePath } from "./lib.ts";
import { ProjectPage } from "./ProjectPage.tsx";
import { ProjectsPage } from "./ProjectsPage.tsx";

export function App() {
  const { data: session, isPending } = authClient.useSession();
  const config = useConfig();
  const path = usePath();

  if (isPending || !config) return <div className="center muted">Loading…</div>;
  if (!session) return <AuthPage config={config} />;

  const match = path.match(/^\/app\/p\/([^/]+)(?:\/(inbox|wall|share))?\/?$/);

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="/app/" onClick={(e) => (e.preventDefault(), navigate("/app/"))}>
          <span aria-hidden="true">🌿</span> Laurels
        </a>
        <div className="topbar-right">
          <span className="muted small">{session.user.email}</span>
          <button className="btn ghost small" onClick={() => authClient.signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main className="content">
        {match ? (
          <ProjectPage key={match[1]} id={match[1]!} tab={(match[2] as "inbox" | "wall" | "share") ?? "inbox"} config={config} />
        ) : (
          <ProjectsPage />
        )}
      </main>
    </div>
  );
}
