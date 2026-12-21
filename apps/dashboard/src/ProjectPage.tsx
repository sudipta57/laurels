import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formSettingsSchema, isSafeMediaUrl, isVideoFileUrl, type TestimonialStatus, type WallSettings } from "@laurels/shared";
import { api, copy, navigate, type AppConfig, type InboxItem, type Project } from "./lib.ts";
import { AlertsCard } from "./AlertsCard.tsx";
import { FormEditor } from "./FormEditor.tsx";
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

  return (
    <>
      <div className="page-head">
        <div>
          <p className="muted small">{{ inbox: "Inbox", wall: "Wall & widget", share: "Collect & share", sales: "Sale emails" }[tab]}</p>
          <h1>{project.name}</h1>
          <a className="muted small" href={`${config.publicUrl}/w/${project.slug}`} target="_blank" rel="noreferrer">
            {config.publicUrl.replace(/^https?:\/\//, "")}/w/{project.slug} ↗
          </a>
        </div>
      </div>
      {tab === "inbox" && <InboxTab project={project} />}
      {tab === "wall" && <WallTab project={project} config={config} onSaved={setProject} />}
      {tab === "share" && <ShareTab project={project} config={config} onSaved={setProject} />}
      {tab === "sales" && <SalesTab project={project} onSaved={setProject} />}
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

function InboxTab({ project }: { project: Project }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [filter, setFilter] = useState<InboxFilter>("pending");
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => {
    api<InboxItem[]>(`/projects/${project.id}/testimonials`).then(setItems).catch((e: Error) => setError(e.message));
  }, [project.id]);
  useEffect(load, [load]);

  async function update(item: InboxItem, patch: Partial<Pick<InboxItem, "status" | "favourite" | "tags" | "highlights">>) {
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
  onUpdate: (p: Partial<Pick<InboxItem, "status" | "favourite" | "tags" | "highlights">>) => void;
  onDelete: () => void;
}) {
  const [tags, setTags] = useState(item.tags.join(", "));
  const [hint, setHint] = useState<string | null>(null);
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

  return (
    <article className={`card inbox-card status-${item.status}`}>
      <header className="inbox-head">
        {isSafeMediaUrl(item.authorAvatarUrl) && <img className="inbox-avatar" src={item.authorAvatarUrl!} alt="" width={40} height={40} />}
        <div className="inbox-who">
          <strong>{item.authorName}</strong>
          {meta && <span className="muted small"> · {meta}</span>}
          <div className="muted small">
            {new Date(item.createdAt).toLocaleDateString()} · via {item.source}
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
      {(item.anonymous || item.authorWebsite || item.authorX || item.authorLinkedin) && (
        <div className="inbox-links small">
          {item.anonymous && <span className="muted">Shown on the wall without their name or photo</span>}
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
      <div className="inbox-actions">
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
        {item.status === "approved" && (
          <button
            className="btn ghost small"
            title="Download a 1200×630 image to post on X or LinkedIn"
            onClick={async () =>
              downloadBlob(
                await renderShareCard(
                  // Anonymous testimonials never show the person's name or photo, on cards either.
                  item.anonymous ? { ...item, authorName: "Verified customer", authorCompany: null, authorAvatarUrl: null } : item,
                  { accent: project.settings.wall.accent, projectName: project.name, badge: true },
                ),
                `testimonial-${(!item.anonymous && slugify(item.authorName)) || "card"}.png`,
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
          {project.settings.forms.length < 10 && <button className="chip" onClick={addForm}>+ New form</button>}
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
        <FormEditor key={formId ?? "main"} project={project} formId={formId} onSaved={onSaved} onDeleted={() => setFormId(null)} />
        <AlertsCard project={project} onSaved={onSaved} />
      </div>
    </div>
  );
}
