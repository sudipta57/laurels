import { useState, type FormEvent } from "react";
import { api, can, navigate, useUnsaved, type AppConfig, type Project } from "./lib.ts";
import { useSmooth } from "./motion.tsx";

/** The project's name and address, and deleting it (owner only). */
export function ProjectSettingsTab({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const [smooth] = useSmooth();
  const editor = can(project, "editor");
  const [name, setName] = useState(project.name);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = name.trim() !== project.name;
  useUnsaved(changed);

  async function rename(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { name: name.trim() } }));
      setMsg({ ok: true, text: "Saved." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <div ref={smooth} className="stack narrow">
      <section className="card stack">
        <h2>Project</h2>
        <form className="inline-form" onSubmit={rename}>
          <label className="field grow">
            <span>Name</span>
            <input value={name} required maxLength={80} disabled={!editor} onChange={(e) => (setName(e.target.value), setMsg(null))} />
          </label>
          {editor && <button className="btn secondary" disabled={!changed || !name.trim()}>Save</button>}
        </form>
        <p className="muted small">Shown on your form, wall and emails.</p>
        {msg && <p className={`small ${msg.ok ? "ok-text" : "error-text"}`} role="status">{msg.text}</p>}
        <div className="field">
          <span>Link name</span>
          <p className="account-email">
            <code>{project.slug}</code>
          </p>
          <span className="muted small">
            Part of your form and wall addresses ({config.publicUrl.replace(/^https?:\/\//, "")}/c/{project.slug}). It can't change, so links and embeds you've shared keep working.
          </span>
        </div>
      </section>
      {project.role === "owner" && <DeleteProjectCard project={project} />}
    </div>
  );
}

function DeleteProjectCard({ project }: { project: Project }) {
  const [smooth] = useSmooth();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = typed.trim() === project.name;

  async function remove(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/projects/${project.id}`, { method: "DELETE" });
      navigate("/app/");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <section ref={smooth} className="card stack danger-zone">
      <h2>Delete this project</h2>
      <p className="small">
        This deletes {project.name} for good: every testimonial with its uploaded photos and videos, every form, wall, widget and setting, its numbers and its connections, for everyone on the team.
        Its links and embeds stop working.
      </p>
      <p className="muted small">Want to keep the testimonials? Download them first from Collect &amp; share.</p>
      <form className="stack" onSubmit={remove}>
        <label className="field">
          <span>Type the project's name, “{project.name}”, to confirm</span>
          <input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <div><button className="btn danger-solid" disabled={!ready || busy}>{busy ? "Deleting…" : "Delete this project"}</button></div>
      </form>
    </section>
  );
}
