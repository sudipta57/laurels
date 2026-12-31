import { Suspense, useEffect, useState } from "react";
import { formSettingsSchema, type Widget } from "@laurels/shared";
import { api, can, leaveOk, useTitle, type AppConfig, type InboxItem, type Project } from "./lib.ts";
import { AlertsCard } from "./AlertsCard.tsx";
import { WebhooksCard } from "./WebhooksCard.tsx";
import { CopyField } from "./CopyField.tsx";
import { EmbedHelp } from "./EmbedHelp.tsx";
import { FormEditor } from "./FormEditor.tsx";
import { ConnectionsTab, useConnections } from "./ConnectionsTab.tsx";
import { RichResultsCard } from "./RichResultsCard.tsx";
import { WallEditor } from "./WallEditor.tsx";
import { LoadError, lazyPage } from "./lazyPage.tsx";
import { External } from "./icons.tsx";
import { useLive, useSmooth } from "./motion.tsx";
import { Plus } from "lucide-react";

// Tabs that download when first opened.
const InboxTab = lazyPage(() => import("./InboxTab.tsx").then((m) => m.InboxTab));
const NumbersTab = lazyPage(() => import("./NumbersTab.tsx").then((m) => m.NumbersTab));
const SalesTab = lazyPage(() => import("./SalesTab.tsx").then((m) => m.SalesTab));
const TeamTab = lazyPage(() => import("./TeamTab.tsx").then((m) => m.TeamTab));
const ProjectSettingsTab = lazyPage(() => import("./ProjectSettingsTab.tsx").then((m) => m.ProjectSettingsTab));

type Tab = "inbox" | "numbers" | "wall" | "share" | "sales" | "team" | "connections" | "settings";
const TAB_NAMES: Record<Tab, string> = { inbox: "Inbox", numbers: "Numbers", wall: "Wall & widgets", share: "Collect & share", sales: "Sale emails", team: "Team", connections: "Connections", settings: "Settings" };

export function ProjectPage({ id, tab, config }: { id: string; tab: Tab; config: AppConfig }) {
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTitle(TAB_NAMES[tab], project?.name);

  useEffect(() => {
    api<Project>(`/projects/${id}`).then(setProject).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <div className="alert">{error}</div>;
  if (!project) return <p className="muted">Loading…</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="muted small">{TAB_NAMES[tab]}</p>
          <h1>
            {project.name} {project.role !== "owner" && <span className="role-pill">{project.role[0]!.toUpperCase() + project.role.slice(1)}</span>}
          </h1>
          <a className="muted small" href={`${config.publicUrl}/w/${project.slug}`} target="_blank" rel="noreferrer">
            {config.publicUrl.replace(/^https?:\/\//, "")}/w/{project.slug}<External />
          </a>
        </div>
      </div>
      {project.takenDown && (
        <div className="alert" role="status">
          The people who run this Laurels server took this project's public pages down
          {project.takenDown.reason ? `: ${project.takenDown.reason}` : "."} Its wall, collection form and widgets show "not found", and its emails don't go out. Reply to any email from Laurels to ask about it.
        </div>
      )}
      <LoadError key={tab}>
      <Suspense fallback={<p className="muted">Loading…</p>}>
      <div className="page-in">
      {tab === "inbox" && <InboxTab project={project} publicUrl={config.publicUrl} badge={config.badge} />}
      {tab === "numbers" && <NumbersTab project={project} />}
      {tab === "wall" && <WallTab project={project} config={config} onSaved={setProject} />}
      {tab === "share" && <ShareTab project={project} config={config} onSaved={setProject} />}
      {tab === "sales" &&
        (can(project, "admin") ? (
          <SalesTab project={project} onSaved={setProject} />
        ) : (
          <div className="card empty">
            <p className="muted">Sale emails are set up by the project's admins.</p>
          </div>
        ))}
      {tab === "team" && <TeamTab project={project} />}
      {tab === "settings" && <ProjectSettingsTab project={project} config={config} onSaved={setProject} />}
      {tab === "connections" &&
        (can(project, "admin") ? (
          <ConnectionsTab project={project} publicUrl={config.publicUrl} />
        ) : (
          <div className="card empty">
            <p className="muted">Connections (your own storage and email) are set up by the project's admins.</p>
          </div>
        ))}
      </div>
      </Suspense>
      </LoadError>
    </>
  );
}

/* ---------- Wall ---------- */

function WallTab({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const widgets = project.settings.widgets;
  const [smooth] = useSmooth();
  const [smoothChips] = useSmooth();

  const loadItems = () => api<InboxItem[]>(`/projects/${project.id}/testimonials?status=approved`).then(setItems).catch(() => setItems([]));
  useEffect(() => {
    loadItems();
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Approved somewhere else in the meantime: the preview shows it when you come back.
  useLive(() => loadItems());

  async function addWidget() {
    if (!leaveOk()) return;
    setError(null);
    const id = Math.random().toString(36).slice(2, 10);
    const n = widgets.length + 1;
    // A new widget starts from the wall's colours, as a marquee.
    const fresh: Widget = { ...project.settings.wall, layout: "marquee", pick: "auto", ids: [], caption: "", id, name: `Widget ${n}` };
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { widgets: [...widgets, fresh] } } }));
      setWidgetId(id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="stack" ref={smooth}>
      <div className="filters form-tabs" role="group" aria-label="Wall and widgets" ref={smoothChips}>
        <button className={`chip ${widgetId === null ? "active" : ""}`} onClick={() => leaveOk() && setWidgetId(null)}>Wall page</button>
        {widgets.map((w) => (
          <button key={w.id} className={`chip ${widgetId === w.id ? "active" : ""}`} onClick={() => leaveOk() && setWidgetId(w.id)}>{w.name}</button>
        ))}
        {widgets.length < 20 && can(project, "editor") && <button className="chip" onClick={addWidget}><Plus size={15} strokeWidth={2.5} aria-hidden="true" />New widget</button>}
      </div>
      {error && <div className="alert">{error}</div>}
      {!can(project, "editor") && <ReadOnlyNote />}
      <fieldset className="readonly" disabled={!can(project, "editor")}>
      <WallEditor
        key={widgetId ?? "wall"}
        project={project}
        config={config}
        widgetId={widgetId}
        items={items}
        onSaved={onSaved}
        onDeleted={() => setWidgetId(null)}
      />
      {widgetId === null && <RichResultsCard project={project} config={config} onSaved={onSaved} />}
      </fieldset>
    </div>
  );
}

/** For viewers: the settings below are shown, not changeable. */
function ReadOnlyNote() {
  return <p className="muted small readonly-note">You're a viewer: you can look around, but only editors and admins can change things.</p>;
}

/* ---------- Collect & share ---------- */

function ShareTab({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const base = config.publicUrl;
  const [formId, setFormId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = formId ? project.settings.forms.find((f) => f.id === formId) : undefined;
  const { info: connections } = useConnections(project.id, can(project, "editor"));
  const link = current ? `${base}/c/${project.slug}/${current.slug}` : `${base}/c/${project.slug}`;
  const [smooth] = useSmooth();
  const [smoothChips] = useSmooth();

  async function addForm() {
    if (!leaveOk()) return;
    setError(null);
    const n = project.settings.forms.length + 2;
    const id = Math.random().toString(36).slice(2, 10);
    const used = new Set(project.settings.forms.map((f) => f.slug));
    let slug = `form-${n}`;
    for (let i = n + 1; used.has(slug); i++) slug = `form-${i}`;
    const fresh = { ...formSettingsSchema.parse({}), id, name: `Form ${n}`, slug };
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { forms: [...project.settings.forms, fresh] } } }));
      setFormId(id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="split">
      <section className="card stack" ref={smooth}>
        <h2>1. Collect</h2>
        <div className="filters form-tabs" role="group" aria-label="Forms" ref={smoothChips}>
          <button className={`chip ${formId === null ? "active" : ""}`} onClick={() => leaveOk() && setFormId(null)}>Main form</button>
          {project.settings.forms.map((f) => (
            <button key={f.id} className={`chip ${formId === f.id ? "active" : ""}`} onClick={() => leaveOk() && setFormId(f.id)}>{f.name}</button>
          ))}
          {project.settings.forms.length < 10 && can(project, "editor") && <button className="chip" onClick={addForm}><Plus size={15} strokeWidth={2.5} aria-hidden="true" />New form</button>}
        </div>
        {error && <div className="alert">{error}</div>}
        <p className="muted small">
          {current ? "A separate form with its own questions, for a launch, an event or a different product." : "Send this link to happy customers."}
        </p>
        <CopyField label="Collection link" value={link} />
        <a className="small" href={link} target="_blank" rel="noreferrer">Open the form<External /></a>

        <h2>2. Show</h2>
        <EmbedHelp slug={project.slug} publicUrl={base} />
        <CopyField label="Public wall page" value={`${base}/w/${project.slug}`} />
        <CopyField label="Embed link for Notion and iframes" value={`${base}/w/${project.slug}/embed`} />
        <CopyField
          label="GitHub README (Markdown image)"
          value={`[![What people say about ${project.name}](${base}/w/${project.slug}/readme.svg)](${base}/w/${project.slug})`}
        />

        <h2>3. Own it</h2>
        <p className="muted small">Download your approved testimonials. The HTML file works with no script, so search engines can read it.</p>
        <div className="row-buttons">
          <a className="btn secondary small" href={`/api/projects/${project.id}/export?format=html`}>Download HTML</a>
          <a className="btn secondary small" href={`/api/projects/${project.id}/export?format=json`}>Download JSON</a>
        </div>
      </section>

      <div className="stack">
        {!can(project, "editor") && <ReadOnlyNote />}
        <fieldset className="readonly" disabled={!can(project, "editor")}>
          <FormEditor key={formId ?? "main"} project={project} formId={formId} onSaved={onSaved} onDeleted={() => setFormId(null)} connections={connections} />
        </fieldset>
        {can(project, "admin") && <AlertsCard project={project} onSaved={onSaved} />}
        {can(project, "admin") && <WebhooksCard project={project} />}
      </div>
    </div>
  );
}
