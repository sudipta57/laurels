import { ANONYMOUS_NAME } from "@laurels/shared";
import { CopyField } from "./CopyField.tsx";
import { slugify, type InboxItem, type Project } from "./lib.ts";
import { downloadBlob, renderShareCard } from "./shareCard.ts";

/** Ways to share one approved testimonial: its own page, embed codes and an image. */
export function SharePanel({ item, project, publicUrl }: { item: InboxItem; project: Project; publicUrl: string }) {
  const page = `${publicUrl}/w/${project.slug}/t/${item.id}`;
  const script = `<div data-laurels-wall="${project.slug}" data-laurels-testimonial="${item.id}"></div>\n<script src="${publicUrl}/widget.js" async></script>`;

  async function downloadCard() {
    // Anonymous testimonials never show the person's name or photo, on cards either.
    const shown = item.anonymous ? { ...item, authorName: ANONYMOUS_NAME, authorCompany: null, authorAvatarUrl: null } : item;
    const blob = await renderShareCard(shown, { accent: project.settings.wall.accent, projectName: project.name, badge: true });
    downloadBlob(blob, `testimonial-${(!item.anonymous && slugify(item.authorName)) || "card"}.png`);
  }

  return (
    <div className="share-panel stack">
      <div className="stack tight">
        <CopyField label="Its own page" value={page} />
        <a className="small" href={page} target="_blank" rel="noreferrer">Open the page ↗</a>
      </div>
      <CopyField label="Embed on your site" value={script} multiline />
      <CopyField label="Link for Notion and iframes" value={`${page}/embed`} />
      <div className="field">
        <span>Image</span>
        <div>
          <button className="btn secondary small" onClick={downloadCard}>Download image (1200×630)</button>
        </div>
      </div>
      {item.anonymous && <p className="muted small">Shared without their name or photo, as they asked.</p>}
    </div>
  );
}
