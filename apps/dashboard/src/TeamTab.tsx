import { useEffect, useState, type FormEvent } from "react";
import { CopyField } from "./CopyField.tsx";
import { api, can, navigate, type Project } from "./lib.ts";
import { useLive, useSmooth } from "./motion.tsx";

type Role = "admin" | "editor" | "viewer";
interface Member {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  status: "joined" | "invited" | "expired";
  you: boolean;
  inviteUrl: string | null;
}
interface Team {
  owner: { name: string | null; email: string | null; you: boolean };
  members: Member[];
}

export const ROLE_HELP: Record<Role, string> = {
  admin: "Everything except deleting the project: the team, alerts, sale emails and webhooks too",
  editor: "Approves testimonials, imports, and changes walls, widgets and forms",
  viewer: "Reads the inbox and numbers, changes nothing",
};

/** Who helps with the project, and inviting more people. */
export function TeamTab({ project }: { project: Project }) {
  const [team, setTeam] = useState<Team | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const admin = can(project, "admin");

  const load = () => api<Team>(`/projects/${project.id}/members`).then(setTeam).catch((e: Error) => setError(e.message));
  useEffect(() => {
    load();
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Someone accepted an invitation in the meantime: show it when you come back.
  useLive(() => load());
  const [smoothCard] = useSmooth();
  const [smoothList] = useSmooth<HTMLUListElement>();
  const [smoothForm] = useSmooth<HTMLFormElement>();

  async function invite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const made = await api<{ email: string; inviteUrl: string }>(`/projects/${project.id}/members`, { method: "POST", body: { email, role } });
      setLink({ email: made.email, url: made.inviteUrl });
      setEmail("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function changeRole(m: Member, next: Role) {
    setError(null);
    await api(`/projects/${project.id}/members/${m.id}`, { method: "PATCH", body: { role: next } }).catch((err: Error) => setError(err.message));
    await load();
  }

  async function remove(m: Member) {
    const leaving = m.you;
    if (!window.confirm(leaving ? `Leave ${project.name}? You'll need a new invitation to come back.` : `Remove ${m.email} from ${project.name}?`)) return;
    setError(null);
    try {
      await api(`/projects/${project.id}/members/${m.id}`, { method: "DELETE" });
      if (leaving) return navigate("/app/");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="split">
      <section className="card stack" ref={smoothCard}>
        <h2>Team</h2>
        {error && <div className="alert">{error}</div>}
        {!team ? (
          <p className="muted">Loading…</p>
        ) : (
          <ul className="team-list" ref={smoothList}>
            <li>
              <div>
                <strong>{team.owner.name || team.owner.email}</strong> {team.owner.you && <span className="muted small">(you)</span>}
                <div className="muted small">{team.owner.email}</div>
              </div>
              <span className="role-pill">Owner</span>
            </li>
            {team.members.map((m) => (
              <li key={m.id}>
                <div>
                  <strong>{m.name || m.email}</strong> {m.you && <span className="muted small">(you)</span>}
                  {m.name && <div className="muted small">{m.email}</div>}
                  {m.status === "invited" && <div className="muted small">Invited, hasn't joined yet</div>}
                  {m.status === "expired" && <div className="muted small">Invitation expired. Invite them again to send a new one.</div>}
                </div>
                <div className="team-actions">
                  {admin ? (
                    <select aria-label={`Role for ${m.email}`} value={m.role} onChange={(e) => changeRole(m, e.target.value as Role)}>
                      <option value="admin">Admin</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  ) : (
                    <span className="role-pill">{m.role[0]!.toUpperCase() + m.role.slice(1)}</span>
                  )}
                  {(admin || m.you) && (
                    <button className="btn ghost small danger" onClick={() => remove(m)}>
                      {m.you ? "Leave" : m.status !== "joined" ? "Cancel invite" : "Remove"}
                    </button>
                  )}
                </div>
                {m.inviteUrl && m.status === "invited" && (
                  <div className="team-link">
                    <CopyField label="Invitation link" value={m.inviteUrl} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {team && admin && team.members.length === 0 && (
          <p className="muted small">It's just you for now. Invite teammates to help review and approve testimonials.</p>
        )}
      </section>

      {/* On phones this is below the list: shown together with it, so it doesn't jump down when the list arrives. */}
      {(team || error) && <aside className="card settings" aria-label={admin ? "Invite someone" : "Your role"}>
        {admin ? (
          <form className="stack" onSubmit={invite} ref={smoothForm}>
            <h2>Invite someone</h2>
            <label className="field">
              <span>Email</span>
              <input type="email" required value={email} placeholder="teammate@example.com" onChange={(e) => setEmail(e.target.value)} />
            </label>
            <fieldset className="field plain">
              <legend>Role</legend>
              {(["admin", "editor", "viewer"] as const).map((r) => (
                <label key={r} className="check role-choice">
                  <input type="radio" name="invite-role" checked={role === r} onChange={() => setRole(r)} />
                  <span>
                    <strong>{r[0]!.toUpperCase() + r.slice(1)}</strong>
                    <span className="muted small"> · {ROLE_HELP[r]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <button className="btn">Send invitation</button>
            <p className="muted small">They get an email with a link, and must sign in with that address to join. Only the owner can delete the project.</p>
            {link && (
              <div className="stack">
                <div className="notice" role="status">Invitation sent to {link.email}. You can also share the link yourself:</div>
                <CopyField label="Invitation link" value={link.url} />
              </div>
            )}
          </form>
        ) : (
          <div className="stack">
            <h2>Your role</h2>
            <p>
              <span className="role-pill">{project.role[0]!.toUpperCase() + project.role.slice(1)}</span>
            </p>
            <p className="muted small">{project.role === "owner" ? "" : ROLE_HELP[project.role as Role]}. Ask an admin to change it.</p>
          </div>
        )}
      </aside>}
    </div>
  );
}
