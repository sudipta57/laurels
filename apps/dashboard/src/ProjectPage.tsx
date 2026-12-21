import { useCallback, useEffect, useMemo, useState } from "react";
import { isSafeMediaUrl, isVideoFileUrl, type FormSettings, type TestimonialStatus, type WallSettings } from "@laurels/shared";
import { api, copy, navigate, type AppConfig, type InboxItem, type Project } from "./lib.ts";
import { AlertsCard } from "./AlertsCard.tsx";
import { ImportPanel } from "./ImportPanel.tsx";
import { SalesTab } from "./SalesTab.tsx";
import { downloadBlob, renderShareCard } from "./shareCard.ts";
import { slugify } from "./lib.ts";
import { WallPreview } from "./WallPreview.tsx";

type Tab = "inbox" | "wall" | "share" | "sales";

export function ProjectPage({ id, tab, config }: { id: string; tab: Tab; config: AppConfig }) {
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Project>(`/projects/${id}`).then(setProject).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <div className="alert">{error}</div>;
  if (!project) return <p className="muted">Loading…</p>;

  const go = (t: Tab) => navigate(`/app/p/${id}/${t}`);

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link small" onClick={() => navigate("/app/")}>← All projects</button>
          <h1>{project.name}</h1>
          <a className="muted small" href={`${config.publicUrl}/w/${project.slug}`} target="_blank" rel="noreferrer">
            {config.publicUrl.replace(/^https?:\/\//, "")}/w/{project.slug} ↗
          </a>
        </div>
      </div>
      <nav className="tabs" role="tablist">
        {(["inbox", "wall", "share", "sales"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => go(t)}>
            {{ inbox: "Inbox", wall: "Wall", share: "Collect & share", sales: "Sale emails" }[t]}
          </button>
        ))}
      </nav>
      {tab === "inbox" && <InboxTab project={project} />}
      {tab === "wall" && <WallTab project={project} config={config} onSaved={setProject} />}
      {tab === "share" && <ShareTab project={project} config={config} onSaved={setProject} />}
      {tab === "sales" && <SalesTab project={project} onSaved={setProject} />}
    </>
  );
}

/* ---------- Inbox ---------- */

const FILTERS: { key: TestimonialStatus | "all"; label: string }[] = [
  { key: "pending", label: "New" },
  { key: "approved", label: "Approved" },
  { key: "hidden", label: "Hidden" },
  { key: "all", label: "All" },
];

function InboxTab({ project }: { project: Project }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [filter, setFilter] = useState<TestimonialStatus | "all">("pending");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => {
    api<InboxItem[]>(`/projects/${project.id}/testimonials`).then(setItems).catch((e: Error) => setError(e.message));
  }, [project.id]);
  useEffect(load, [load]);

  async function update(item: InboxItem, patch: Partial<Pick<InboxItem, "status" | "favourite" | "tags">>) {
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
    const c: Record<string, number> = { all: items?.length ?? 0, pending: 0, approved: 0, hidden: 0 };
    for (const t of items ?? []) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [items]);
  const visible = (items ?? []).filter((t) => filter === "all" || t.status === filter);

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
        {!importing && (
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
            <InboxCard key={t.id} item={t} project={project} onUpdate={(p) => update(t, p)} onDelete={() => remove(t)} />
          ))}
        </div>
      )}
    </>
  );
}

function InboxCard({
  item,
  project,
  onUpdate,
  onDelete,
}: {
  item: InboxItem;
  project: Project;
  onUpdate: (p: Partial<Pick<InboxItem, "status" | "favourite" | "tags">>) => void;
  onDelete: () => void;
}) {
  const [tags, setTags] = useState(item.tags.join(", "));
  const meta = [item.authorRole, item.authorCompany].filter(Boolean).join(" · ");

  function saveTags() {
    const next = [...new Set(tags.split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 10);
    if (next.join(",") !== item.tags.join(",")) onUpdate({ tags: next });
    setTags(next.join(", "));
  }

  return (
    <article className={`card inbox-card status-${item.status}`}>
      <header className="inbox-head">
        {isSafeMediaUrl(item.authorAvatarUrl) && <img className="inbox-avatar" src={item.authorAvatarUrl!} alt="" width={40} height={40} />}
        <div className="inbox-who">
          <strong>{item.authorName}</strong>
          {meta && <span className="muted small"> · {meta}</span>}
          <div className="muted small">
            {new Date(item.createdAt).toLocaleDateString()} · via {item.source}
            {item.authorEmail && <> · {item.authorEmail}</>}
          </div>
        </div>
        <span className={`status ${item.status}`}>{item.status === "pending" ? "new" : item.status}</span>
      </header>
      {item.rating ? <div className="stars" aria-label={`${item.rating} out of 5`}>{"★".repeat(item.rating)}</div> : null}
      <p className="quote">{item.text}</p>
      {item.videoUrl &&
        (isVideoFileUrl(item.videoUrl) ? (
          <video className="inbox-video" src={item.videoUrl} controls playsInline preload="metadata" />
        ) : (
          <a className="small" href={item.videoUrl} target="_blank" rel="noreferrer">▶ Video: {item.videoUrl}</a>
        ))}
      <div className="inbox-actions">
        {item.status !== "approved" && <button className="btn small" onClick={() => onUpdate({ status: "approved" })}>Approve</button>}
        {item.status !== "hidden" && <button className="btn secondary small" onClick={() => onUpdate({ status: "hidden" })}>Hide</button>}
        <button
          className={`btn ghost small ${item.favourite ? "fav" : ""}`}
          aria-pressed={item.favourite}
          onClick={() => onUpdate({ favourite: !item.favourite })}
          title="Favourites show first on your wall"
        >
          {item.favourite ? "★ Favourite" : "☆ Favourite"}
        </button>
        <input
          className="tags"
          value={tags}
          placeholder="Tags, comma separated"
          aria-label="Tags"
          onChange={(e) => setTags(e.target.value)}
          onBlur={saveTags}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        />
        {item.status === "approved" && (
          <button
            className="btn ghost small"
            title="Download a 1200×630 image to post on X or LinkedIn"
            onClick={async () =>
              downloadBlob(
                await renderShareCard(item, { accent: project.settings.wall.accent, projectName: project.name, badge: true }),
                `testimonial-${slugify(item.authorName) || "card"}.png`,
              )
            }
          >
            Image card
          </button>
        )}
        <button className="btn ghost small danger" onClick={onDelete}>Delete</button>
      </div>
    </article>
  );
}

/* ---------- Wall ---------- */

function WallTab({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const [settings, setSettings] = useState<WallSettings>(project.settings.wall);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<InboxItem[]>(`/projects/${project.id}/testimonials?status=approved`).then(setItems).catch(() => setItems([]));
  }, [project.id]);

  const set = <K extends keyof WallSettings>(k: K, v: WallSettings[K]) => {
    setSettings((s) => ({ ...s, [k]: v }));
    setSaved(false);
  };

  async function save() {
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { wall: settings } } }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="split settings-left">
      <aside className="card settings">
        <label className="field">
          <span>Layout</span>
          <select value={settings.layout} onChange={(e) => set("layout", e.target.value as WallSettings["layout"])}>
            <option value="grid">Grid</option>
            <option value="carousel">Carousel</option>
            <option value="single">Single card</option>
          </select>
        </label>
        <label className="field">
          <span>Theme</span>
          <select value={settings.theme} onChange={(e) => set("theme", e.target.value as WallSettings["theme"])}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="field">
          <span>Accent colour</span>
          <input type="color" value={settings.accent} onChange={(e) => set("accent", e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.showRating} onChange={(e) => set("showRating", e.target.checked)} />
          Show star ratings
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.onlyFavourites} onChange={(e) => set("onlyFavourites", e.target.checked)} />
          Only show favourites
        </label>
        {error && <div className="alert">{error}</div>}
        <button className="btn wide" onClick={save} disabled={saved}>{saved ? "Saved" : "Save changes"}</button>
      </aside>
      <section>
        <p className="muted small">Live preview of approved testimonials</p>
        <WallPreview items={items} settings={settings} badge={config.badge} />
      </section>
    </div>
  );
}

/* ---------- Collect & share ---------- */

function CopyField({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="field">
      <span>{label}</span>
      <div className="copy-row">
        {multiline ? <textarea readOnly value={value} rows={3} /> : <input readOnly value={value} />}
        <button
          className="btn secondary small"
          onClick={async () => {
            setCopied(await copy(value));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function ShareTab({ project, config, onSaved }: { project: Project; config: AppConfig; onSaved: (p: Project) => void }) {
  const base = config.publicUrl;
  const snippet = `<div data-laurels-wall="${project.slug}"></div>\n<script src="${base}/widget.js" async></script>`;
  const [form, setForm] = useState<FormSettings>(project.settings.form);
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormSettings>(k: K, v: FormSettings[K]) => {
    setForm((s) => ({ ...s, [k]: v }));
    setSaved(false);
  };

  async function save() {
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { form } } }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="split">
      <section className="card stack">
        <h2>1. Collect</h2>
        <p className="muted small">Send this link to happy customers.</p>
        <CopyField label="Collection link" value={`${base}/c/${project.slug}`} />
        <a className="small" href={`${base}/c/${project.slug}`} target="_blank" rel="noreferrer">Open the form ↗</a>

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
        <aside className="card settings">
          <h2>Collection form</h2>
          <label className="field">
            <span>Heading</span>
            <input value={form.heading} maxLength={120} onChange={(e) => set("heading", e.target.value)} />
          </label>
          <label className="field">
            <span>Question</span>
            <textarea value={form.prompt} maxLength={500} rows={3} onChange={(e) => set("prompt", e.target.value)} />
          </label>
          <label className="field">
            <span>Thank-you message</span>
            <input value={form.thankYou} maxLength={300} onChange={(e) => set("thankYou", e.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={form.askRating} onChange={(e) => set("askRating", e.target.checked)} />
            Ask for a star rating
          </label>
          <label className="check">
            <input type="checkbox" checked={form.askVideo} onChange={(e) => set("askVideo", e.target.checked)} />
            Ask for a video link
          </label>
          {error && <div className="alert">{error}</div>}
          <button className="btn wide" onClick={save} disabled={saved}>{saved ? "Saved" : "Save form"}</button>
        </aside>
        <AlertsCard project={project} onSaved={onSaved} />
      </div>
    </div>
  );
}
