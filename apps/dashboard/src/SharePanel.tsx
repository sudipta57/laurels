import { useEffect, useMemo, useState } from "react";
import { ANONYMOUS_NAME } from "@laurels/shared";
import { CopyField } from "./CopyField.tsx";
import { slugify, type InboxItem, type Project } from "./lib.ts";
import { CARD_DESIGNS, CARD_SIZES, downloadBlob, renderShareCard, type CardDesign, type CardSize } from "./shareCard.ts";
import { External } from "./icons.tsx";
import { useSmooth } from "./motion.tsx";

const CHOICE_KEY = "laurels:image-card";

/** The design and size picked last time, so the next card starts there. */
function savedChoice(): { design: CardDesign; size: CardSize } {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? "{}") as { design?: string; size?: string };
    const design = CARD_DESIGNS.find((d) => d.id === saved.design)?.id ?? "paper";
    const size = CARD_SIZES.find((s) => s.id === saved.size)?.id ?? "landscape";
    return { design, size };
  } catch {
    return { design: "paper", size: "landscape" };
  }
}

/** Ways to share one approved testimonial: its own page, embed codes and an image. */
export function SharePanel({ item, project, publicUrl, badge }: { item: InboxItem; project: Project; publicUrl: string; badge: boolean }) {
  const [smooth] = useSmooth();
  const page = `${publicUrl}/w/${project.slug}/t/${item.id}`;
  const script = `<div data-laurels-wall="${project.slug}" data-laurels-testimonial="${item.id}"></div>\n<script src="${publicUrl}/widget.js" async></script>`;
  const [choice, setChoice] = useState(savedChoice);
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Anonymous testimonials never show the person's name or photo, on cards either.
  const shown = useMemo(
    () => (item.anonymous ? { ...item, authorName: ANONYMOUS_NAME, authorCompany: null, authorAvatarUrl: null } : item),
    [item],
  );

  useEffect(() => {
    let live = true;
    let url: string | null = null;
    setError(null);
    renderShareCard(shown, { ...choice, accent: project.settings.wall.accent, projectName: project.name, badge })
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [shown, choice, project.settings.wall.accent, project.name, badge]);

  const pick = (next: Partial<typeof choice>) => setChoice((prev) => ({ ...prev, ...next }));
  useEffect(() => {
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
    } catch {
      /* private mode: just don't remember */
    }
  }, [choice]);

  const size = CARD_SIZES.find((s) => s.id === choice.size)!;
  const filename = `testimonial-${(!item.anonymous && slugify(item.authorName)) || "card"}-${choice.design}-${size.w}x${size.h}.png`;

  return (
    <div ref={smooth} className="share-panel stack">
      <div className="stack tight">
        <CopyField label="Its own page" value={page} />
        <a className="small" href={page} target="_blank" rel="noreferrer">Open the page<External /></a>
      </div>
      <CopyField label="Embed on your site" value={script} multiline />
      <CopyField label="Link for Notion and iframes" value={`${page}/embed`} />
      <div className="field">
        <span>Image</span>
        <div className="stack tight">
          <div className="filters card-choices" role="group" aria-label="Design">
            {CARD_DESIGNS.map((d) => (
              <button key={d.id} className={`chip ${choice.design === d.id ? "active" : ""}`} aria-pressed={choice.design === d.id} onClick={() => pick({ design: d.id })}>
                {d.name}
              </button>
            ))}
          </div>
          <div className="filters card-choices" role="group" aria-label="Size">
            {CARD_SIZES.map((s) => (
              <button key={s.id} className={`chip ${choice.size === s.id ? "active" : ""}`} aria-pressed={choice.size === s.id} onClick={() => pick({ size: s.id })}>
                {s.w}×{s.h} <span className="count">{s.use}</span>
              </button>
            ))}
          </div>
          <div className="card-preview">
            {error ? <div className="alert">{error}</div> : image ? <img src={image.url} alt={`Preview: ${CARD_DESIGNS.find((d) => d.id === choice.design)!.name}, ${size.w}×${size.h}`} /> : <p className="muted small">Drawing…</p>}
          </div>
          <div>
            <button className="btn secondary small" disabled={!image} onClick={() => image && downloadBlob(image.blob, filename)}>
              Download PNG
            </button>
          </div>
        </div>
      </div>
      {item.anonymous && <p className="muted small">Shared without their name or photo, as they asked.</p>}
    </div>
  );
}
