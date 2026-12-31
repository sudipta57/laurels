import { useEffect, useState, type FormEvent } from "react";
import { api, navigate, slugify, useTitle, type Project } from "./lib.ts";
import { useLive, useSmooth } from "./motion.tsx";

export function ProjectsPage({ publicUrl }: { publicUrl: string }) {
  useTitle("Your projects");
  const [smooth] = useSmooth();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Project[]>("/projects").then(setProjects).catch((e: Error) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  // New testimonials (and projects you were added to) show when you come back to the page.
  useLive(() => load());

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Your projects</h1>
          <p className="muted">One project for each product or business: its own forms, inbox, wall and widgets.</p>
        </div>
      </div>
      {error && <div className="alert">{error}</div>}
      <NewProject publicUrl={publicUrl} onCreated={(p) => navigate(`/app/p/${p.id}/share`)} />
      {projects === null ? (
        <p className="muted">Loading…</p>
      ) : projects.length === 0 ? (
        <div className="card empty">
          <strong>Start your first project</strong>
          <p className="muted">Make one for each product or business you collect testimonials for. Each gets its own collection link, inbox and wall.</p>
        </div>
      ) : (
        <div ref={smooth} className="grid">
          {projects.map((p) => (
            <a
              key={p.id}
              className="card project-card"
              href={`/app/p/${p.id}`}
              onClick={(e) => (e.preventDefault(), navigate(`/app/p/${p.id}`))}
            >
              <strong>{p.name}</strong>
              {p.role !== "owner" && <span className="role-pill">{p.role[0]!.toUpperCase() + p.role.slice(1)}</span>}
              <span className="muted small">/{p.slug}</span>
              <span className="small">
                {p.counts?.total ?? 0} {p.counts?.total === 1 ? "testimonial" : "testimonials"}
                {p.counts?.pending ? <span className="pill">{p.counts.pending} new</span> : null}
              </span>
            </a>
          ))}
        </div>
      )}
    </>
  );
}

function NewProject({ publicUrl, onCreated }: { publicUrl: string; onCreated: (p: Project) => void }) {
  const [smooth] = useSmooth();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await api<Project>("/projects", { method: "POST", body: { name, slug } }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={smooth} className="card new-project" onSubmit={submit}>
      <label className="field">
        <span>Product name</span>
        <input
          value={name}
          placeholder="Acme Notes"
          required
          maxLength={80}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
        />
      </label>
      <label className="field">
        <span>Link name</span>
        <input
          value={slug}
          placeholder="acme-notes"
          required
          pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
          title="3–40 lowercase letters, numbers or dashes"
          onChange={(e) => {
            setSlugTouched(true);
            setError(null);
            setSlug(e.target.value.toLowerCase());
          }}
        />
      </label>
      <button className="btn" disabled={busy}>{busy ? "Creating…" : "Create project"}</button>
      <p className="muted small full new-project-hint">
        Your form will be at <strong>{publicUrl.replace(/^https?:\/\//, "")}/c/{slug || "link-name"}</strong> and your wall at …/w/{slug || "link-name"}.
      </p>
      {error && <div className="alert full">{error}</div>}
    </form>
  );
}
