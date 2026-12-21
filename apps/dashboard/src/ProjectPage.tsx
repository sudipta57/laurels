import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formSettingsSchema, isSafeMediaUrl, isVideoFileUrl, type TestimonialStatus, type Widget } from "@laurels/shared";
import { api, can, navigate, type AppConfig, type InboxItem, type Project } from "./lib.ts";
import { AlertsCard } from "./AlertsCard.tsx";
import { WebhooksCard } from "./WebhooksCard.tsx";
import { CopyField } from "./CopyField.tsx";
import { FormEditor } from "./FormEditor.tsx";
import { ImportPanel } from "./ImportPanel.tsx";
import { SalesTab } from "./SalesTab.tsx";
import { SharePanel } from "./SharePanel.tsx";
import { NumbersTab } from "./NumbersTab.tsx";
import { TeamTab } from "./TeamTab.tsx";
import { RichResultsCard } from "./RichResultsCard.tsx";
import { WallEditor } from "./WallEditor.tsx";

type Tab = "inbox" | "numbers" | "wall" | "share" | "sales" | "team";

export function ProjectPage({ id, tab, config }: { id: string; tab: Tab; config: AppConfig }) {
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Project>(`/projects/${id}`).then(setProject).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <div className="alert">{error}</div>;
  if (!project) return <p className="muted">Loading…</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="muted small">{{ inbox: "Inbox", numbers: "Numbers", wall: "Wall & widgets", share: "Collect & share", sales: "Sale emails", team: "Team" }[tab]}</p>
          <h1>
            {project.name} {project.role !== "owner" && <span className="role-pill">{project.role[0]!.toUpperCase() + project.role.slice(1)}</span>}
          </h1>
          <a className="muted small" href={`${config.publicUrl}/w/${project.slug}`} target="_blank" rel="noreferrer">
            {config.publicUrl.replace(/^https?:\/\//, "")}/w/{project.slug} ↗
          </a>
        </div>
      </div>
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
    </>
  );
}

/* ---------- Inbox ---------- */

type InboxFilter = TestimonialStatus | "all" | "private";

const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: "pending", label: "New" },
  { key: "approved", label: "Approved" },
  { key: "hidden", label: "Hidden" },
  { key: "private", label: "Private feedback" },
  { key: "all", label: "All" },
];

function InboxTab({ project, publicUrl, badge }: { project: Project; publicUrl: string; badge: boolean }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [filter, setFilter] = useState<InboxFilter>("pending");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => {
    api<InboxItem[]>(`/projects/${project.id}/testimonials`).then(setItems).catch((e: Error) => setError(e.message));
  }, [project.id]);
  useEffect(load, [load]);

  async function update(item: InboxItem, patch: Partial<Pick<InboxItem, "status" | "favourite" | "tags" | "highlights" | "rewarded">>) {
    setItems((prev) => prev?.map((t) => (t.id === item.id ? { ...t, ...patch } : t)) ?? null);
    try {
      await api(`/testimonials/${item.id}`, { method: "PATCH", body: patch });
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  }

  async function remove(item: InboxItem) {
    if (!window.confirm(`Delete the testimonial from ${item.authorName}? This can't be undone.`)) return;
    setItems((prev) => prev?.filter((t) => t.id !== item.id) ?? null);
    await api(`/testimonials/${item.id}`, { method: "DELETE" }).catch((e: Error) => (setError(e.message), load()));
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items?.length ?? 0, pending: 0, approved: 0, hidden: 0, private: 0 };
    for (const t of items ?? []) {
      const k = t.kind === "feedback" ? "private" : t.status;
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [items]);
  const visible = (items ?? []).filter((t) =>
    filter === "all" ? true : filter === "private" ? t.kind === "feedback" : t.kind !== "feedback" && t.status === filter,
  );

  return (
    <>
      {error && <div className="alert">{error}</div>}
      <div className="filters">
        {FILTERS.map((f) => (
          <button key={f.key} className={`chip ${filter === f.key ? "active" : ""}`} onClick={() => setFilter(f.key)}>
            {f.label} <span className="count">{counts[f.key] ?? 0}</span>
          </button>
        ))}
        <span className="spacer" />
        {!importing && can(project, "editor") && (
          <button className="btn secondary small" onClick={() => setImporting(true)}>
            Import
          </button>
        )}
      </div>
      {importing && <ImportPanel projectId={project.id} onDone={load} onClose={() => setImporting(false)} />}
      {items === null ? (
        <p className="muted">Loading…</p>
      ) : visible.length === 0 ? (
        <div className="card empty">
          {filter === "pending" ? (
            <>
              <strong>No new testimonials.</strong>
              <p className="muted">
                Share your collection link from{" "}
                <button className="link" onClick={() => navigate(`/app/p/${project.id}/share`)}>Collect & share</button>.
              </p>
            </>
          ) : (
            <p className="muted">Nothing here.</p>
          )}
        </div>
      ) : (
        <div className="inbox">
          {visible.map((t) => (
            <InboxCard key={t.id} item={t} project={project} publicUrl={publicUrl} badge={badge} onUpdate={(p) => update(t, p)} onDelete={() => remove(t)} />
          ))}
        </div>
      )}
    </>
  );
}

/** How the inbox names where a testimonial came from. */
const SOURCE_LABELS: Record<string, string> = { mcp: "an AI app", appstore: "the App Store", googleplay: "Google Play" };

function InboxCard({
  item,
  project,
  publicUrl,
  badge,
  onUpdate,
  onDelete,
}: {
  item: InboxItem;
  project: Project;
  publicUrl: string;
  badge: boolean;
  onUpdate: (p: Partial<Pick<InboxItem, "status" | "favourite" | "tags" | "highlights" | "rewarded">>) => void;
  onDelete: () => void;
}) {
  const [tags, setTags] = useState(item.tags.join(", "));
  const [hint, setHint] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const quoteRef = useRef<HTMLParagraphElement>(null);
  const highlights = item.highlights ?? [];

  /** Turns the words selected in the testimonial into a highlight. */
  function highlightSelection() {
    const sel = window.getSelection();
    const words = sel?.toString().trim() ?? "";
    const inside = !!sel?.anchorNode && !!quoteRef.current?.contains(sel.anchorNode);
    if (!words || !inside || !item.text.includes(words)) {
      setHint("Select a few words in the testimonial first, then press Highlight.");
      return;
    }
    if (highlights.length >= 5) {
      setHint("Five highlights at most. Remove one first.");
      return;
    }
    setHint(null);
    sel?.removeAllRanges();
    if (!highlights.includes(words)) onUpdate({ highlights: [...highlights, words] });
  }
  const meta = [item.authorRole, item.authorCompany].filter(Boolean).join(" · ");

  function saveTags() {
    const next = [...new Set(tags.split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 10);
    if (next.join(",") !== item.tags.join(",")) onUpdate({ tags: next });
    setTags(next.join(", "));
  }

  // Approved testimonials can be shared on their own, by anyone on the team.
  const shareButton = item.status === "approved" && item.kind !== "feedback" && (
    <button className={`btn ghost small ${sharing ? "fav" : ""}`} aria-expanded={sharing} onClick={() => setSharing(!sharing)}>
      Share
    </button>
  );

  return (
    <article className={`card inbox-card status-${item.status}`}>
      <header className="inbox-head">
        {isSafeMediaUrl(item.authorAvatarUrl) && <img className="inbox-avatar" src={item.authorAvatarUrl!} alt="" width={40} height={40} />}
        <div className="inbox-who">
          <strong>{item.authorName}</strong>
          {meta && <span className="muted small"> · {meta}</span>}
          <div className="muted small">
            {new Date(item.createdAt).toLocaleDateString()} · via {SOURCE_LABELS[item.source] ?? item.source}
            {item.formId && <> · {project.settings.forms.find((f) => f.id === item.formId)?.name ?? "a deleted form"}</>}
            {item.authorEmail && <> · {item.authorEmail}</>}
          </div>
        </div>
        {item.kind === "feedback" ? (
          <span className="status private">private</span>
        ) : (
          <span className={`status ${item.status}`}>{item.status === "pending" ? "new" : item.status}</span>
        )}
      </header>
      {item.rating ? <div className="stars" aria-label={`${item.rating} out of 5`}>{"★".repeat(item.rating)}</div> : null}
      <p className="quote" ref={quoteRef}>
        <Highlighted text={item.text} phrases={highlights} />
      </p>
      {highlights.length > 0 && (
        <div className="highlights small">
          <span className="muted">Highlights</span>
          {highlights.map((h) => (
            <span key={h} className="hl-chip">
              {h}
              <button aria-label={`Remove the highlight "${h}"`} onClick={() => onUpdate({ highlights: highlights.filter((x) => x !== h) })}>×</button>
            </span>
          ))}
        </div>
      )}
      {hint && <p className="muted small">{hint}</p>}
      {item.answers.length > 0 && (
        <dl className="answers">
          {item.answers.map((a, i) => (
            <div key={i}>
              <dt>{a.question}</dt>
              <dd>{a.answer}</dd>
            </div>
          ))}
        </dl>
      )}
      {(item.anonymous || item.rewarded || item.authorWebsite || item.authorX || item.authorLinkedin) && (
        <div className="inbox-links small">
          {item.anonymous && <span className="muted">Shown on the wall without their name or photo</span>}
          {item.rewarded && <span className="muted">Got a thank-you reward: walls say so</span>}
          {item.authorWebsite && <a href={item.authorWebsite} target="_blank" rel="noreferrer nofollow">{item.authorWebsite.replace(/^https?:\/\//, "")} ↗</a>}
          {item.authorX && <a href={`https://x.com/${item.authorX}`} target="_blank" rel="noreferrer nofollow">@{item.authorX} on X ↗</a>}
          {item.authorLinkedin && <a href={item.authorLinkedin} target="_blank" rel="noreferrer nofollow">LinkedIn ↗</a>}
        </div>
      )}
      {item.videoUrl &&
        (isVideoFileUrl(item.videoUrl) ? (
          <video className="inbox-video" src={item.videoUrl} controls playsInline preload="metadata" />
        ) : (
          <a className="small" href={item.videoUrl} target="_blank" rel="noreferrer">▶ Video: {item.videoUrl}</a>
        ))}
      {can(project, "editor") && <div className="inbox-actions">
        {item.kind !== "feedback" && item.status !== "approved" && <button className="btn small" onClick={() => onUpdate({ status: "approved" })}>Approve</button>}
        {item.kind !== "feedback" && item.status !== "hidden" && <button className="btn secondary small" onClick={() => onUpdate({ status: "hidden" })}>Hide</button>}
        {item.kind !== "feedback" && <button
          className={`btn ghost small ${item.favourite ? "fav" : ""}`}
          aria-pressed={item.favourite}
          onClick={() => onUpdate({ favourite: !item.favourite })}
          title="Favourites show first on your wall"
        >
          {item.favourite ? "★ Favourite" : "☆ Favourite"}
        </button>}
        {item.kind !== "feedback" && item.source !== "form" && (
          <button
            className={`btn ghost small ${item.rewarded ? "fav" : ""}`}
            aria-pressed={item.rewarded}
            title="Did they get something for it, like a coupon or a free month? Walls then say so."
            onClick={() => onUpdate({ rewarded: !item.rewarded })}
          >
            {item.rewarded ? "✓ Got a reward" : "Got a reward?"}
          </button>
        )}
        {item.kind !== "feedback" && (
          <button
            className="btn ghost small"
            title="Select words in the testimonial, then press this to make them stand out on your walls"
            // Keep the selection when the button is pressed.
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={highlightSelection}
          >
            Highlight
          </button>
        )}
        <input
          className="tags"
          value={tags}
          placeholder="Tags, comma separated"
          aria-label="Tags"
          onChange={(e) => setTags(e.target.value)}
          onBlur={saveTags}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        />
        {shareButton}
        <button className="btn ghost small danger" onClick={onDelete}>Delete</button>
      </div>}
      {!can(project, "editor") && shareButton && <div className="inbox-actions">{shareButton}</div>}
      {sharing && shareButton && <SharePanel item={item} project={project} publicUrl={publicUrl} badge={badge} />}
    </article>
  );
}

/** The text with its highlighted phrases marked, as walls show them. */
function Highlighted({ text, phrases }: { text: string; phrases: string[] }) {
  const ranges: [number, number][] = [];
  for (const p of phrases) {
    const at = text.indexOf(p);
    if (!p.trim() || at < 0 || ranges.some(([a, b]) => at < b && at + p.length > a)) continue;
    ranges.push([at, at + p.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const parts: React.ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([a, b], i) => {
    parts.push(text.slice(pos, a), <mark key={i}>{text.slice(a, b)}</mark>);
    pos = b;
  });
  parts.push(text.slice(pos));
  return <>{parts}</>;
}

/* ---------- Wall ---------- */

function WallTab({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const widgets = project.settings.widgets;

  useEffect(() => {
    api<InboxItem[]>(`/projects/${project.id}/testimonials?status=approved`).then(setItems).catch(() => setItems([]));
  }, [project.id]);

  async function addWidget() {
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
    <div className="stack">
      <div className="filters form-tabs" role="group" aria-label="Wall and widgets">
        <button className={`chip ${widgetId === null ? "active" : ""}`} onClick={() => setWidgetId(null)}>Wall page</button>
        {widgets.map((w) => (
          <button key={w.id} className={`chip ${widgetId === w.id ? "active" : ""}`} onClick={() => setWidgetId(w.id)}>{w.name}</button>
        ))}
        {widgets.length < 20 && can(project, "editor") && <button className="chip" onClick={addWidget}>+ New widget</button>}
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
  const snippet = `<div data-laurels-wall="${project.slug}"></div>\n<script src="${base}/widget.js" async></script>`;
  const [formId, setFormId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = formId ? project.settings.forms.find((f) => f.id === formId) : undefined;
  const link = current ? `${base}/c/${project.slug}/${current.slug}` : `${base}/c/${project.slug}`;

  async function addForm() {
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
      <section className="card stack">
        <h2>1. Collect</h2>
        <div className="filters form-tabs" role="group" aria-label="Forms">
          <button className={`chip ${formId === null ? "active" : ""}`} onClick={() => setFormId(null)}>Main form</button>
          {project.settings.forms.map((f) => (
            <button key={f.id} className={`chip ${formId === f.id ? "active" : ""}`} onClick={() => setFormId(f.id)}>{f.name}</button>
          ))}
          {project.settings.forms.length < 10 && can(project, "editor") && <button className="chip" onClick={addForm}>+ New form</button>}
        </div>
        {error && <div className="alert">{error}</div>}
        <p className="muted small">
          {current ? "A separate form with its own questions, for a launch, an event or a different product." : "Send this link to happy customers."}
        </p>
        <CopyField label="Collection link" value={link} />
        <a className="small" href={link} target="_blank" rel="noreferrer">Open the form ↗</a>

        <h2>2. Show</h2>
        <CopyField label="Embed on your site (any HTML, Framer, Webflow)" value={snippet} multiline />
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
          <FormEditor key={formId ?? "main"} project={project} formId={formId} onSaved={onSaved} onDeleted={() => setFormId(null)} />
        </fieldset>
        {can(project, "admin") && <AlertsCard project={project} onSaved={onSaved} />}
        {can(project, "admin") && <WebhooksCard project={project} />}
      </div>
    </div>
  );
}
