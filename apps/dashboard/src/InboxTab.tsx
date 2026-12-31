import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BULK_LIMIT,
  inboxFilterSchema,
  isSafeMediaUrl,
  isVideoFileUrl,
  matchesInboxFilter,
  RATING_FILTERS,
  tagsInUse,
  TESTIMONIAL_SOURCES,
  type BulkAction,
  type InboxFilter,
  type RatingFilter,
  type TestimonialStatus,
} from "@laurels/shared";
import { api, can, copy, formatDate, type InboxItem, type Project } from "./lib.ts";
import { AskPanel } from "./AskPanel.tsx";
import { ImportPanel } from "./ImportPanel.tsx";
import { SharePanel } from "./SharePanel.tsx";
import { External } from "./icons.tsx";
import { Check, CirclePlay, Inbox, Star, X } from "lucide-react";
import { Stars } from "./icons.tsx";
import { fadeIn, Reveal, useLast, useLive, usePresence, useRefs, useSmooth } from "./motion.tsx";

/* ---------- Inbox ---------- */

/** A brand-new inbox: where testimonials come from, with a way to start each. */
function FirstEmpty({ editor, link, onAsk, onImport }: { editor: boolean; link: string; onAsk: () => void; onImport: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Inbox className="empty-icon" size={40} strokeWidth={1.5} aria-hidden="true" />
      <strong>Your first testimonial will land here</strong>
      {editor ? (
        <>
          <p className="muted">Send your collection link to a happy customer. What they write comes here first, for you to approve.</p>
          <div className="row-buttons empty-actions">
            <button className="btn small" onClick={async () => setCopied(await copy(link))}>{copied ? "Link copied" : "Copy collection link"}</button>
            <button className="btn secondary small" onClick={onAsk}>Ask by email</button>
            <button className="btn secondary small" onClick={onImport}>Import ones you have</button>
          </div>
        </>
      ) : (
        <p className="muted">Testimonials arrive here once the team shares the collection link.</p>
      )}
    </>
  );
}

type View = TestimonialStatus | "all" | "private";

const VIEWS: { key: View; label: string }[] = [
  { key: "pending", label: "New" },
  { key: "approved", label: "Approved" },
  { key: "hidden", label: "Hidden" },
  { key: "private", label: "Private feedback" },
  { key: "all", label: "All" },
];

/** Filters other than the view chips. */
type Extra = Omit<InboxFilter, "status" | "kind">;
const EXTRA_KEYS = ["rating", "source", "tag", "form", "media", "q"] as const;

const RATING_NAMES: Record<RatingFilter, string> = { "5": "5 stars", "4up": "4 stars and up", "3up": "3 stars and up", low: "1 or 2 stars", none: "No stars" };
const SOURCE_NAMES: Record<string, string> = {
  form: "Your forms",
  link: "Pasted links",
  csv: "CSV files",
  extension: "Browser extension",
  email: "Email",
  mcp: "AI apps",
  appstore: "App Store",
  googleplay: "Google Play",
};

/** The view and filters live in the address, so a filtered inbox can be bookmarked or shared with the team. */
function readUrl(): { view: View; extra: Extra } {
  const q = new URLSearchParams(window.location.search);
  const view = VIEWS.some((v) => v.key === q.get("view")) ? (q.get("view") as View) : "pending";
  const parsed = inboxFilterSchema.safeParse(Object.fromEntries(EXTRA_KEYS.map((k) => [k, q.get(k) || undefined])));
  return { view, extra: parsed.success ? parsed.data : {} };
}

function writeUrl(view: View, extra: Extra) {
  const q = new URLSearchParams();
  if (view !== "pending") q.set("view", view);
  for (const k of EXTRA_KEYS) if (extra[k]) q.set(k, String(extra[k]));
  const next = `${window.location.pathname}${q.size ? `?${q}` : ""}`;
  if (next !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, "", next);
}

const inView = (t: InboxItem, view: View) =>
  view === "all" ? true : view === "private" ? t.kind === "feedback" : t.kind !== "feedback" && t.status === view;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function bulkMessage(action: BulkAction, changed: number, skipped: number, tag?: string): string {
  const n = plural(changed, "testimonial");
  const done = {
    approve: `Approved ${n}.`,
    hide: `Hid ${n}.`,
    pending: `Moved ${n} back to New.`,
    favourite: `Marked ${n} as favourites.`,
    unfavourite: `Took ${n} out of favourites.`,
    addTag: `Tagged ${n} “${tag}”.`,
    removeTag: `Took “${tag}” off ${n}.`,
    delete: `Deleted ${n}.`,
  }[action];
  if (!skipped) return done;
  const why = action === "addTag" ? "already tagged, or at 10 tags" : action === "removeTag" ? "didn't have it" : "already like that, or private feedback";
  return `${done} ${skipped === 1 ? "1 other was" : `${skipped} others were`} left as before (${why}).`;
}

export function InboxTab({ project, publicUrl, badge }: { project: Project; publicUrl: string; badge: boolean }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const initial = useMemo(readUrl, []);
  const [view, setView] = useState<View>(initial.view);
  const [extra, setExtra] = useState<Extra>(initial.extra);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [panel, setPanel] = useState<"import" | "ask" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The last approve, hide or move back to New, so a wrong tap can be undone. */
  const [undo, setUndo] = useState<{ item: InboxItem; prev: TestimonialStatus; text: string } | null>(null);
  const clearNotices = () => (setNotice(null), setUndo(null));
  const [busy, setBusy] = useState(false);
  /** Counts bulk actions, to reset the bar (out of the tag field) after each one. */
  const [round, setRound] = useState(0);
  const editor = can(project, "editor");
  const [smoothTab] = useSmooth<HTMLDivElement>();
  const [smoothList, animateList] = useSmooth<HTMLDivElement>();
  const list = useRef<HTMLDivElement | null>(null);
  const listRef = useRefs(smoothList, list);

  /** Testimonials that came in while the inbox was open: they glow for a moment. */
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const [heard, setHeard] = useState("");
  const arrivedTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(arrivedTimer.current), []);
  /** Goes up when a change made here starts and when it ends, so a check for news that overlapped one is dropped, not shown over it. */
  const changes = useRef(0);
  const shown = useRef<InboxItem[] | null>(null);
  shown.current = items;
  const lastJson = useRef("");

  const load = useCallback(
    (live = false) => {
      const started = changes.current;
      api<InboxItem[]>(`/projects/${project.id}/testimonials`)
        .then((rows) => {
          if (live && started !== changes.current) return;
          const json = JSON.stringify(rows);
          if (live && json === lastJson.current) return;
          lastJson.current = json;
          const before = shown.current;
          if (live && before) {
            const known = new Set(before.map((t) => t.id));
            const fresh = rows.filter((t) => !known.has(t.id));
            if (fresh.length) {
              setArrived(new Set(fresh.map((t) => t.id)));
              setHeard(fresh.length === 1 ? `New testimonial from ${fresh[0]!.authorName}.` : `${fresh.length} new testimonials.`);
              window.clearTimeout(arrivedTimer.current);
              arrivedTimer.current = window.setTimeout(() => setArrived(new Set()), 4000);
            }
          }
          setItems(rows);
        })
        .catch((e: Error) => !live && setError(e.message));
    },
    [project.id],
  );
  useEffect(() => load(), [load]);
  // New testimonials show up without a reload: when you come back to the page, and every 20 seconds while you're on it.
  useLive(() => load(true), 20_000);
  useEffect(() => writeUrl(view, extra), [view, extra]);

  /** Wraps a change made here, so news fetched meanwhile can't undo it on screen. */
  async function change<T>(run: () => Promise<T>): Promise<T> {
    changes.current++;
    try {
      return await run();
    } finally {
      changes.current++;
    }
  }

  /** Another view: a fresh list fades in, instead of every card animating on its own. */
  function show(next: View) {
    clearNotices();
    if (next === view) return;
    animateList(false);
    setView(next);
    requestAnimationFrame(() => {
      animateList(true);
      fadeIn(list.current);
    });
  }

  async function update(item: InboxItem, patch: Partial<Pick<InboxItem, "status" | "favourite" | "tags" | "highlights" | "rewarded">>, undoing = false) {
    if (patch.status && patch.status !== item.status && !undoing) {
      const done = { approved: "Approved", hidden: "Hid", pending: "Moved back to New:" }[patch.status];
      setNotice(null);
      setUndo({ item, prev: item.status, text: `${done} ${item.authorName}'s testimonial.` });
    }
    setItems((prev) => prev?.map((t) => (t.id === item.id ? { ...t, ...patch } : t)) ?? null);
    try {
      await change(() => api(`/testimonials/${item.id}`, { method: "PATCH", body: patch }));
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  }

  async function remove(item: InboxItem) {
    if (!window.confirm(`Delete the testimonial from ${item.authorName}? This can't be undone.`)) return;
    setItems((prev) => prev?.filter((t) => t.id !== item.id) ?? null);
    await change(() => api(`/testimonials/${item.id}`, { method: "DELETE" })).catch((e: Error) => (setError(e.message), load()));
  }

  const matching = useMemo(() => (items ?? []).filter((t) => matchesInboxFilter(t, extra)), [items, extra]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: matching.length, pending: 0, approved: 0, hidden: 0, private: 0 };
    for (const t of matching) {
      const k = t.kind === "feedback" ? "private" : t.status;
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [matching]);
  const visible = useMemo(() => matching.filter((t) => inView(t, view)), [matching, view]);
  const tags = useMemo(() => tagsInUse(items ?? []), [items]);
  const sources = useMemo(() => [...new Set((items ?? []).map((t) => t.source))], [items]);
  const active = EXTRA_KEYS.filter((k) => k !== "q" && extra[k]).length;
  const filtering = active > 0 || !!extra.q?.trim();

  // Only what's on screen stays selected, so an action never reaches testimonials you can't see.
  useEffect(() => {
    setSelected((prev) => {
      const shown = new Set(visible.map((t) => t.id));
      const next = new Set([...prev].filter((id) => shown.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [visible]);

  const setFilter = <K extends keyof Extra>(key: K, value: Extra[K] | "") => {
    clearNotices();
    setExtra((prev) => {
      const next = { ...prev };
      if (value === "" || value === undefined) delete next[key];
      else next[key] = value as Extra[K];
      return next;
    });
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = visible.length > 0 && visible.every((t) => selected.has(t.id));

  async function bulk(action: BulkAction, tag?: string) {
    const ids = visible.filter((t) => selected.has(t.id)).map((t) => t.id);
    if (!ids.length) return;
    if (action === "delete" && !window.confirm(`Delete ${plural(ids.length, "testimonial")}? This can't be undone.`)) return;
    setBusy(true);
    setError(null);
    clearNotices();
    let changed = 0;
    let skipped = 0;
    changes.current++;
    try {
      // The server takes a few dozen at a time.
      for (let i = 0; i < ids.length; i += BULK_LIMIT) {
        const part = ids.slice(i, i + BULK_LIMIT);
        const r = await api<{ changed: number; skipped: number; items?: InboxItem[] }>(`/projects/${project.id}/testimonials/bulk`, {
          method: "POST",
          body: { action, ids: part, ...(tag ? { tag } : {}) },
        });
        changed += r.changed;
        skipped += r.skipped;
        if (action === "delete") {
          const gone = new Set(part);
          setItems((prev) => prev?.filter((t) => !gone.has(t.id)) ?? null);
        } else if (r.items?.length) {
          const byId = new Map(r.items.map((t) => [t.id, t]));
          setItems((prev) => prev?.map((t) => byId.get(t.id) ?? t) ?? null);
        }
      }
      setNotice(bulkMessage(action, changed, skipped, tag));
      // What's still on screen stays selected (to tag, then approve); the rest drops out by itself.
      setRound((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
      load();
    } finally {
      changes.current++;
      setBusy(false);
    }
  }

  const forms = project.settings.forms;
  const barOn = editor && items !== null && visible.length > 0 && selected.size > 0;
  const bar = usePresence(barOn);
  const barCount = useLast(selected.size, barOn);

  return (
    <>
      <div className="inbox-tab" ref={smoothTab}>
      {error && <div className="alert">{error}</div>}
      <div className="filters">
        {VIEWS.map((f) => (
          <button key={f.key} className={`chip ${view === f.key ? "active" : ""}`} aria-pressed={view === f.key} onClick={() => show(f.key)}>
            {/* A count that changes gives a little bump. */}
            {f.label} <span className="count" key={counts[f.key] ?? 0}>{counts[f.key] ?? 0}</span>
          </button>
        ))}
        <span className="spacer" />
        {editor && (
          <span className="row-buttons">
            <button className="btn secondary small" aria-expanded={panel === "ask"} onClick={() => setPanel(panel === "ask" ? null : "ask")}>
              Ask by email
            </button>
            <button className="btn secondary small" aria-expanded={panel === "import"} onClick={() => setPanel(panel === "import" ? null : "import")}>
              Import
            </button>
          </span>
        )}
      </div>
      {panel === "import" && <ImportPanel projectId={project.id} onDone={() => load()} onClose={() => setPanel(null)} />}
      {panel === "ask" && <AskPanel project={project} onClose={() => setPanel(null)} />}

      <div className="filter-bar">
        <input
          type="search"
          className="filter-search"
          value={extra.q ?? ""}
          placeholder="Search words, names or emails"
          aria-label="Search testimonials"
          maxLength={200}
          onChange={(e) => setFilter("q", e.target.value)}
        />
        <button className="btn secondary small filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
          Filters{active ? ` · ${active}` : ""}
        </button>
        <div className={`filter-selects ${filtersOpen ? "open" : ""}`}>
          <select aria-label="Stars" className={extra.rating ? "on" : ""} value={extra.rating ?? ""} onChange={(e) => setFilter("rating", e.target.value as RatingFilter)}>
            <option value="">Any stars</option>
            {RATING_FILTERS.map((r) => (
              <option key={r} value={r}>{RATING_NAMES[r]}</option>
            ))}
          </select>
          <select aria-label="Source" className={extra.source ? "on" : ""} value={extra.source ?? ""} onChange={(e) => setFilter("source", e.target.value as Extra["source"])}>
            <option value="">Any source</option>
            {TESTIMONIAL_SOURCES.filter((s) => sources.includes(s) || extra.source === s).map((s) => (
              <option key={s} value={s}>{SOURCE_NAMES[s] ?? s}</option>
            ))}
          </select>
          {(tags.length > 0 || extra.tag) && (
            <select aria-label="Tag" className={extra.tag ? "on" : ""} value={extra.tag ?? ""} onChange={(e) => setFilter("tag", e.target.value)}>
              <option value="">Any tag</option>
              {extra.tag && !tags.some((t) => t.toLowerCase() === extra.tag!.toLowerCase()) && <option value={extra.tag}>{extra.tag}</option>}
              {tags.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          )}
          {(forms.length > 0 || extra.form) && (
            <select aria-label="Form" className={extra.form ? "on" : ""} value={extra.form ?? ""} onChange={(e) => setFilter("form", e.target.value)}>
              <option value="">Any form</option>
              <option value="main">Main form</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          )}
          <select aria-label="Type" className={extra.media ? "on" : ""} value={extra.media ?? ""} onChange={(e) => setFilter("media", e.target.value as Extra["media"])}>
            <option value="">Text and video</option>
            <option value="text">Text only</option>
            <option value="video">Video only</option>
          </select>
          {filtering && (
            <button className="link small" onClick={() => setExtra({})}>Clear filters</button>
          )}
        </div>
      </div>

      {notice && <div key={`notice:${notice}`} className="notice inbox-notice" role="status">{notice}</div>}
      {undo && (
        <div key={`undo:${undo.item.id}:${undo.text}`} className="notice inbox-notice undo-notice" role="status">
          {undo.text}{" "}
          <button
            className="link"
            onClick={() => {
              const { item, prev } = undo;
              setUndo(null);
              void update(item, { status: prev }, true);
            }}
          >
            Undo
          </button>
        </div>
      )}

      <p className="sr-only" role="status">{heard}</p>
      {items === null ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          {editor && visible.length > 0 && (
            <label className="check select-all small">
              <input
                type="checkbox"
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = selected.size > 0 && !allSelected;
                }}
                onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((t) => t.id)))}
              />
              {selected.size ? `${selected.size} of ${visible.length} selected` : `Select all ${visible.length}`}
            </label>
          )}
          <div className="inbox" ref={listRef}>
          {visible.length === 0 ? (
        <div key="empty" className="card empty">
          {filtering ? (
            <>
              <strong>Nothing in {VIEWS.find((v) => v.key === view)!.label} matches these filters.</strong>
              <p className="muted">
                <button className="link" onClick={() => setExtra({})}>Clear filters</button>
              </p>
            </>
          ) : items.length === 0 ? (
            <FirstEmpty editor={editor} link={`${publicUrl}/c/${project.slug}`} onAsk={() => setPanel("ask")} onImport={() => setPanel("import")} />
          ) : view === "pending" ? (
            <>
              <strong>You're all caught up</strong>
              <p className="muted">New testimonials land here first. Approve them to put them on your wall.</p>
            </>
          ) : view === "approved" ? (
            <>
              <strong>Nothing approved yet</strong>
              <p className="muted">Approved testimonials show on your wall and widgets.</p>
              {(counts.pending ?? 0) > 0 && (
                <button className="btn secondary small empty-action" onClick={() => show("pending")}>
                  Review {plural(counts.pending ?? 0, "new testimonial")}
                </button>
              )}
            </>
          ) : view === "hidden" ? (
            <>
              <strong>Nothing hidden</strong>
              <p className="muted">Testimonials you hide stay here, off your wall, until you approve or delete them.</p>
            </>
          ) : (
            <>
              <strong>No private feedback</strong>
              <p className="muted">When someone gives a low rating, the form asks what could be better instead. Their answer comes here, never onto your wall.</p>
            </>
          )}
        </div>
          ) : (
            visible.map((t) => (
              <InboxCard
                key={t.id}
                item={t}
                project={project}
                publicUrl={publicUrl}
                badge={badge}
                arrived={arrived.has(t.id)}
                selected={selected.has(t.id)}
                onSelect={editor ? () => toggle(t.id) : undefined}
                onUpdate={(p) => update(t, p)}
                onDelete={() => remove(t)}
              />
            ))
          )}
          </div>
        </>
      )}
      </div>
      {bar.mounted && (
        <BulkBar round={round} leaving={bar.leaving} count={barCount} tags={tags} busy={busy} onAction={bulk} onClear={() => setSelected(new Set())} />
      )}
    </>
  );
}

/** Actions for the selected testimonials. It stays at the bottom of the screen while you scroll. */
function BulkBar({
  round,
  leaving,
  count,
  tags,
  busy,
  onAction,
  onClear,
}: {
  /** Goes up after each action, which puts the bar back to its buttons. */
  round: number;
  /** True while it slides away. */
  leaving: boolean;
  count: number;
  tags: string[];
  busy: boolean;
  onAction: (a: BulkAction, tag?: string) => void;
  onClear: () => void;
}) {
  const [tagging, setTagging] = useState(false);
  const [tag, setTag] = useState("");
  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    setTagging(false);
    setTag("");
    if (more.current) more.current.open = false;
  }, [round]);

  // The "More" menu closes when you click anywhere else.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (more.current?.open && !more.current.contains(e.target as Node)) more.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const pick = (a: BulkAction) => {
    if (more.current) more.current.open = false;
    onAction(a);
  };
  const clean = tag.trim().slice(0, 30);

  return (
    <div className={`bulk-bar${leaving ? " leaving" : ""}`} role="region" aria-label="Selected testimonials" aria-busy={busy} inert={leaving || undefined}>
      <strong className="bulk-count">{count} selected</strong>
      {tagging ? (
        <form
          className="bulk-tag"
          onSubmit={(e) => {
            e.preventDefault();
            if (clean) onAction("addTag", clean);
          }}
        >
          <input list="inbox-tags" value={tag} placeholder="Tag" aria-label="Tag" maxLength={30} autoFocus onChange={(e) => setTag(e.target.value)} />
          <datalist id="inbox-tags">
            {tags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <button className="btn small" type="submit" disabled={!clean || busy}>Add</button>
          <button className="btn secondary small" type="button" disabled={!clean || busy} onClick={() => onAction("removeTag", clean)}>Remove</button>
          <button className="btn ghost small" type="button" onClick={() => setTagging(false)}>Back</button>
        </form>
      ) : (
        <>
          <button className="btn small" disabled={busy} onClick={() => onAction("approve")}>Approve</button>
          <button className="btn secondary small" disabled={busy} onClick={() => onAction("hide")}>Hide</button>
          <button className="btn secondary small" disabled={busy} onClick={() => setTagging(true)}>Tag</button>
          <details className="menu" ref={more}>
            <summary className="btn secondary small">More</summary>
            <div className="menu-list" role="menu">
              <button role="menuitem" disabled={busy} onClick={() => pick("pending")}>Move back to New</button>
              <button role="menuitem" disabled={busy} onClick={() => pick("favourite")}>Favourite</button>
              <button role="menuitem" disabled={busy} onClick={() => pick("unfavourite")}>Remove favourite</button>
              <button role="menuitem" className="danger" disabled={busy} onClick={() => pick("delete")}>Delete</button>
            </div>
          </details>
        </>
      )}
      <span className="spacer" />
      <button className="btn ghost small" onClick={onClear} aria-label="Clear the selection"><X size={18} aria-hidden="true" /></button>
    </div>
  );
}

/** How the inbox names where a testimonial came from. */
const SOURCE_LABELS: Record<string, string> = { mcp: "an AI app", appstore: "the App Store", googleplay: "Google Play" };

function InboxCard({
  item,
  project,
  publicUrl,
  badge,
  arrived,
  selected,
  onSelect,
  onUpdate,
  onDelete,
}: {
  item: InboxItem;
  project: Project;
  publicUrl: string;
  badge: boolean;
  /** Just came in while the inbox was open. */
  arrived: boolean;
  selected: boolean;
  /** Editors can select testimonials for bulk actions. */
  onSelect?: () => void;
  onUpdate: (p: Partial<Pick<InboxItem, "status" | "favourite" | "tags" | "highlights" | "rewarded">>) => void;
  onDelete: () => void;
}) {
  const [tags, setTags] = useState(item.tags.join(", "));
  // Bulk tagging (or a teammate) changes the tags from outside. Compared as text, so a refresh doesn't wipe what you're typing.
  const savedTags = item.tags.join(", ");
  useEffect(() => setTags(savedTags), [savedTags]);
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
    <article className={`card inbox-card status-${item.status}${selected ? " selected" : ""}${arrived ? " arrived" : ""}`}>
      <header className="inbox-head">
        {onSelect && (
          <label className="tap inbox-select"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select the testimonial from ${item.authorName}`} /></label>
        )}
        {isSafeMediaUrl(item.authorAvatarUrl) && <img className="inbox-avatar" src={item.authorAvatarUrl!} alt="" width={40} height={40} />}
        <div className="inbox-who">
          <strong>{item.authorName}</strong>
          {meta && <span className="muted small"> · {meta}</span>}
          <div className="muted small">
            {formatDate(item.createdAt)} · via {SOURCE_LABELS[item.source] ?? item.source}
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
      {item.rating ? <div><Stars rating={item.rating} /></div> : null}
      <p className="quote" ref={quoteRef}>
        <Highlighted text={item.text} phrases={highlights} />
      </p>
      <Reveal show={highlights.length > 0} gap={12}>
        <div className="highlights small">
          <span className="muted">Highlights</span>
          {highlights.map((h) => (
            <span key={h} className="hl-chip">
              {h}
              <button aria-label={`Remove the highlight "${h}"`} onClick={() => onUpdate({ highlights: highlights.filter((x) => x !== h) })}><X size={12} strokeWidth={2.5} aria-hidden="true" /></button>
            </span>
          ))}
        </div>
      </Reveal>
      <Reveal show={!!hint} gap={12}>
        <p className="muted small inbox-hint">{hint}</p>
      </Reveal>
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
          {item.authorWebsite && <a href={item.authorWebsite} target="_blank" rel="noreferrer nofollow">{item.authorWebsite.replace(/^https?:\/\//, "")}<External /></a>}
          {item.authorX && <a href={`https://x.com/${item.authorX}`} target="_blank" rel="noreferrer nofollow">@{item.authorX} on X<External /></a>}
          {item.authorLinkedin && <a href={item.authorLinkedin} target="_blank" rel="noreferrer nofollow">LinkedIn<External /></a>}
        </div>
      )}
      {item.videoUrl &&
        (isVideoFileUrl(item.videoUrl) ? (
          <video className="inbox-video" src={item.videoUrl} controls playsInline preload="metadata" />
        ) : (
          <a className="small icon-link" href={item.videoUrl} target="_blank" rel="noreferrer"><CirclePlay size={15} aria-hidden="true" />Video: {item.videoUrl}<External /></a>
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
          <Star key={String(item.favourite)} className={item.favourite ? "pop" : undefined} size={15} fill={item.favourite ? "currentColor" : "none"} aria-hidden="true" />Favourite
        </button>}
        {item.kind !== "feedback" && item.source !== "form" && (
          <button
            className={`btn ghost small ${item.rewarded ? "fav" : ""}`}
            aria-pressed={item.rewarded}
            title="Did they get something for it, like a coupon or a free month? Walls then say so."
            onClick={() => onUpdate({ rewarded: !item.rewarded })}
          >
            {item.rewarded ? <><Check size={15} strokeWidth={2.5} aria-hidden="true" />Got a reward</> : "Got a reward?"}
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
      <Reveal show={sharing && !!shareButton} gap={12}>
        <SharePanel item={item} project={project} publicUrl={publicUrl} badge={badge} />
      </Reveal>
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
