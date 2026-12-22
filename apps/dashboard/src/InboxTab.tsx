import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSafeMediaUrl, isVideoFileUrl, type TestimonialStatus } from "@laurels/shared";
import { api, can, navigate, type InboxItem, type Project } from "./lib.ts";
import { ImportPanel } from "./ImportPanel.tsx";
import { SharePanel } from "./SharePanel.tsx";

/* ---------- Inbox ---------- */

type InboxFilter = TestimonialStatus | "all" | "private";

const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: "pending", label: "New" },
  { key: "approved", label: "Approved" },
  { key: "hidden", label: "Hidden" },
  { key: "private", label: "Private feedback" },
  { key: "all", label: "All" },
];

export function InboxTab({ project, publicUrl, badge }: { project: Project; publicUrl: string; badge: boolean }) {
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
