import { useMemo, useState } from "react";
import { ANONYMOUS_NAME, type WallLayout, type WallSettings, type Widget } from "@laurels/shared";
import { CopyField } from "./CopyField.tsx";
import { EmbedHelp } from "./EmbedHelp.tsx";
import { Section, Toggle } from "./FormEditor.tsx";
import { api, useUnsaved, type AppConfig, type InboxItem, type Project } from "./lib.ts";
import { SaveBar } from "./SaveBar.tsx";
import { WallPreview } from "./WallPreview.tsx";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useSmooth } from "./motion.tsx";

/** The templates, in the order the picker shows them. */
export const TEMPLATES: { id: WallLayout; name: string; hint: string }[] = [
  { id: "grid", name: "Masonry", hint: "Every testimonial, in tidy columns" },
  { id: "carousel", name: "Carousel", hint: "A row of cards to swipe through" },
  { id: "marquee", name: "Marquee", hint: "Short quotes that drift sideways" },
  { id: "list", name: "List", hint: "One column, beside a sign-up button" },
  { id: "quotes", name: "Pull quotes", hint: "Highlighted phrases, big and short" },
  { id: "single", name: "Single", hint: "Your best testimonial on its own" },
  { id: "hero", name: "Hero quote", hint: "One big quote for the top of a page" },
  { id: "badge", name: "Rating badge", hint: "4.9 stars from 120 testimonials" },
  { id: "avatars", name: "Avatar strip", hint: "Faces, stars and a line of praise" },
  { id: "logos", name: "Company logos", hint: "Where your customers work" },
  { id: "toast", name: "Toast popup", hint: "Pops up in a corner, one at a time" },
];

const CAPTION_DEFAULTS: Partial<Record<WallLayout, string>> = {
  badge: "from {count} testimonials",
  avatars: "Loved by our customers",
  logos: "Trusted by people at",
};

/** Anonymous testimonials show as the public sees them, in the preview too. */
function asPublic(item: InboxItem): InboxItem {
  return item.anonymous ? { ...item, authorName: ANONYMOUS_NAME, authorCompany: null, authorAvatarUrl: null } : item;
}

/** One wall or widget: its template, look, and which testimonials it shows. */
export function WallEditor({
  project,
  config,
  widgetId,
  items,
  onSaved,
  onDeleted,
}: {
  project: Project;
  config: AppConfig;
  widgetId: string | null;
  items: InboxItem[];
  onSaved: (p: Project) => void;
  onDeleted: () => void;
}) {
  const [smoothEmbed] = useSmooth();
  const [smoothPicker] = useSmooth();
  const [smooth] = useSmooth();
  const widget = widgetId ? project.settings.widgets.find((w) => w.id === widgetId) : undefined;
  const [look, setLook] = useState<WallSettings>(widget ?? project.settings.wall);
  const [name, setName] = useState(widget?.name ?? "");
  const [tags, setTags] = useState(look.tags.join(", "));
  const [saved, setSaved] = useState(true);
  useUnsaved(!saved);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof WallSettings>(k: K, v: WallSettings[K]) => {
    setLook((s) => ({ ...s, [k]: v }));
    setSaved(false);
  };
  const setTagsText = (text: string) => {
    setTags(text);
    set("tags", [...new Set(text.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 10));
  };

  const approved = useMemo(() => items.filter((i) => i.kind !== "feedback").map(asPublic), [items]);
  const knownTags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const base = config.publicUrl;
  const summary = look.layout === "badge" || look.layout === "avatars";
  const captioned = look.layout in CAPTION_DEFAULTS;

  async function save() {
    setError(null);
    const settings = widget
      ? { widgets: project.settings.widgets.map((w): Widget => (w.id === widget.id ? { ...w, ...look, name: name.trim() || w.name } : w)) }
      : { wall: look };
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings } }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove() {
    if (!widget || !window.confirm(`Delete the widget “${widget.name}”? It disappears from every site it's embedded on.`)) return;
    try {
      onSaved(await api<Project>(`/projects/${project.id}`, { method: "PATCH", body: { settings: { widgets: project.settings.widgets.filter((w) => w.id !== widget.id) } } }));
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const picked = look.ids.map((id) => approved.find((i) => i.id === id)).filter((i): i is InboxItem => !!i);
  const unpicked = approved.filter((i) => !look.ids.includes(i.id));
  const move = (id: string, by: number) => {
    const ids = [...look.ids];
    const at = ids.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    set("ids", ids);
  };

  const iframe = `${base}/w/${project.slug}/embed${widget ? `?widget=${widget.id}` : ""}`;

  return (
    <div className="split settings-left page-in">
      <aside ref={smooth} className="card settings wall-editor" aria-label={widget ? "Widget settings" : "Wall settings"}>
        <div className="card-title">
          <h2>{widget ? "Widget" : "Wall page"}</h2>
        </div>
        {widget ? (
          <label className="field">
            <span>Name <span className="muted">(only you see it)</span></span>
            <input value={name} maxLength={60} onChange={(e) => (setName(e.target.value), setSaved(false))} />
          </label>
        ) : (
          <p className="muted small">Your public page of testimonials. It's also what the main embed code shows.</p>
        )}

        <Section title="Template" hint={TEMPLATES.find((t) => t.id === look.layout)?.name} open>
          <div className="templates" role="radiogroup" aria-label="Template">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={look.layout === t.id}
                className={`template ${look.layout === t.id ? "active" : ""}`}
                onClick={() => set("layout", t.id)}
              >
                <strong>{t.name}</strong>
                <span>{t.hint}</span>
              </button>
            ))}
          </div>
        </Section>

        <Section title="Look">
          <div className="two-col">
            <label className="field">
              <span>Theme</span>
              <select value={look.theme} onChange={(e) => set("theme", e.target.value as WallSettings["theme"])}>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <label className="field">
              <span>Accent colour</span>
              <input type="color" value={look.accent} onChange={(e) => set("accent", e.target.value)} />
            </label>
          </div>
          {captioned && (
            <label className="field">
              <span>Words</span>
              <input
                value={look.caption}
                maxLength={80}
                placeholder={CAPTION_DEFAULTS[look.layout]}
                onChange={(e) => set("caption", e.target.value)}
              />
              <span className="muted small">“{"{count}"}” becomes the number of testimonials.</span>
            </label>
          )}
          <Toggle checked={look.showRating} onChange={(v) => set("showRating", v)}>Show star ratings</Toggle>
          <Toggle checked={look.showSource} onChange={(v) => set("showSource", v)}>Show where it was posted (X, LinkedIn, G2…)</Toggle>
          <Toggle checked={look.showHighlights} onChange={(v) => set("showHighlights", v)}>Make highlighted words stand out</Toggle>
          <Toggle checked={look.gravatar} onChange={(v) => set("gravatar", v)}>
            Use Gravatar photos when there's none
          </Toggle>
          {look.gravatar && (
            <p className="muted small">
              Laurels fetches each person's photo from gravatar.com and passes it on, so their email never reaches your page or Gravatar's
              logs of your visitors. Photos show on your site, not in this preview.
            </p>
          )}
        </Section>

        <Section title="Testimonials" hint={look.pick === "auto" ? "Automatic" : `${picked.length} picked`} open>
          <div className="segmented" role="group" aria-label="How testimonials are chosen">
            <button className={look.pick === "auto" ? "active" : ""} onClick={() => set("pick", "auto")}>Automatically</button>
            <button className={look.pick === "manual" ? "active" : ""} onClick={() => set("pick", "manual")}>By hand</button>
          </div>
          {look.pick === "auto" ? (
            <>
              <p className="muted small">Every approved testimonial that fits, newest first with favourites on top. New ones appear on their own.</p>
              <Toggle checked={look.onlyFavourites} onChange={(v) => set("onlyFavourites", v)}>Only favourites</Toggle>
              <label className="field">
                <span>With any of these tags</span>
                <input value={tags} placeholder="Any tag" onChange={(e) => setTagsText(e.target.value)} />
                {knownTags.length > 0 && (
                  <span className="tag-suggest">
                    {knownTags
                      .filter((t) => !look.tags.includes(t))
                      .slice(0, 8)
                      .map((t) => (
                        <button key={t} type="button" className="chip small" onClick={() => setTagsText([...look.tags, t].join(", "))}>
                          + {t}
                        </button>
                      ))}
                  </span>
                )}
              </label>
              {project.settings.forms.length > 0 && (
                <fieldset className="field plain">
                  <legend>From these forms</legend>
                  {[{ id: "main", name: "Main form" }, ...project.settings.forms].map((f) => (
                    <Toggle
                      key={f.id}
                      checked={look.forms.includes(f.id)}
                      onChange={(v) => set("forms", v ? [...look.forms, f.id] : look.forms.filter((x) => x !== f.id))}
                    >
                      {f.name}
                    </Toggle>
                  ))}
                  <span className="muted small">None ticked: all forms and imports.</span>
                </fieldset>
              )}
              <div className="two-col">
                <label className="field">
                  <span>Lowest rating</span>
                  <select value={look.minRating} onChange={(e) => set("minRating", Number(e.target.value))}>
                    <option value={0}>Any</option>
                    <option value={3}>3 stars and up</option>
                    <option value={4}>4 stars and up</option>
                    <option value={5}>5 stars only</option>
                  </select>
                </label>
                <label className="field">
                  <span>Kind</span>
                  <select value={look.media} onChange={(e) => set("media", e.target.value as WallSettings["media"])}>
                    <option value="all">Text and video</option>
                    <option value="text">Text only</option>
                    <option value="video">Video only</option>
                  </select>
                </label>
              </div>
            </>
          ) : (
            <div ref={smoothPicker} className="picker">
              {picked.length === 0 && <p className="muted small">Add testimonials below. They show in this order.</p>}
              {picked.map((i, n) => (
                <div key={i.id} className="pick-row picked">
                  <span className="pick-text"><strong>{i.authorName}</strong> {i.text}</span>
                  <button className="icon-btn" aria-label={`Move ${i.authorName} up`} disabled={n === 0} onClick={() => move(i.id, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
                  <button className="icon-btn" aria-label={`Move ${i.authorName} down`} disabled={n === picked.length - 1} onClick={() => move(i.id, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                  <button className="icon-btn" aria-label={`Remove ${i.authorName}`} onClick={() => set("ids", look.ids.filter((x) => x !== i.id))}><X size={16} aria-hidden="true" /></button>
                </div>
              ))}
              {unpicked.length > 0 && <p className="muted small picker-label">Approved testimonials</p>}
              {unpicked.map((i) => (
                <div key={i.id} className="pick-row">
                  <span className="pick-text"><strong>{i.authorName}</strong> {i.text}</span>
                  <button className="icon-btn" aria-label={`Add ${i.authorName}`} disabled={look.ids.length >= 100} onClick={() => set("ids", [...look.ids, i.id])}>+</button>
                </div>
              ))}
            </div>
          )}
          {!summary && (
            <label className="field">
              <span>Show at most</span>
              <input type="number" min={0} max={100} value={look.limit || ""} placeholder="All" onChange={(e) => set("limit", Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
            </label>
          )}
        </Section>

        {widget && <button className="btn ghost small danger fe-delete" onClick={remove}>Delete this widget</button>}
        {error && <div className="alert">{error}</div>}
        <SaveBar saved={saved} onSave={save} label={widget ? "Save widget" : "Save wall"} />
      </aside>

      <section className="stack">
        <p className="muted small">{look.layout === "toast" ? "Preview: on your site it pops up in the bottom-left corner" : "Live preview of approved testimonials"}</p>
        <WallPreview items={approved} settings={look} badge={config.badge} wallUrl={`${base}/w/${project.slug}`} float={look.layout === "toast"} />
        <div ref={smoothEmbed} className="card stack">
          <h2>Add it to your site</h2>
          {!saved && <p className="muted small">Save first: your site shows the saved version.</p>}
          <EmbedHelp slug={project.slug} publicUrl={base} widgetId={widget?.id} />
          <CopyField label="WordPress shortcode (with the Laurels plugin)" value={`[laurels wall="${project.slug}"${widget ? ` widget="${widget.id}"` : ""}]`} />
          <CopyField label="Link for Notion and iframes" value={iframe} />
          {!widget && <CopyField label="Public wall page" value={`${base}/w/${project.slug}`} />}
        </div>
      </section>
    </div>
  );
}
