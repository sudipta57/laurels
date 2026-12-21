import { DEFAULT_ACCENT } from "./brand.ts";
import type { PublicTestimonial, WallSettings } from "./schemas.ts";
import { isSafeMediaUrl, isVideoFileUrl } from "./uploads.ts";
import { parseVideoUrl, videoEmbedUrl } from "./video.ts";

export const LAURELS_HOME = "https://laurels.dev";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHttpsUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

/** Favourites first, then newest first. */
export function sortForWall(items: PublicTestimonial[]): PublicTestimonial[] {
  return [...items].sort((a, b) => {
    if (a.favourite !== b.favourite) return a.favourite ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function renderStars(rating: number): string {
  const r = Math.max(0, Math.min(5, Math.round(rating)));
  return `<div class="lw-stars" role="img" aria-label="${r} out of 5 stars">${"★".repeat(r)}<span class="lw-stars-off">${"★".repeat(5 - r)}</span></div>`;
}

function renderCard(t: PublicTestimonial, s: WallSettings): string {
  const video = parseVideoUrl(t.videoUrl);
  const videoFile = !video && isVideoFileUrl(t.videoUrl) ? t.videoUrl : null;
  const avatar = isSafeMediaUrl(t.authorAvatarUrl) ? t.authorAvatarUrl : null;
  const source = safeHttpsUrl(t.sourceUrl);
  const meta = [t.authorRole, t.authorCompany].filter(Boolean).map(escapeHtml).join(" · ");

  return `<figure class="lw-card">
${s.showRating && t.rating ? renderStars(t.rating) : ""}
${video ? `<div class="lw-video"><iframe src="${escapeHtml(videoEmbedUrl(video))}" title="Video testimonial from ${escapeHtml(t.authorName)}" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe></div>` : ""}
${videoFile ? `<div class="lw-video"><video src="${escapeHtml(videoFile)}" controls playsinline preload="metadata" aria-label="Video testimonial from ${escapeHtml(t.authorName)}"></video></div>` : ""}
<blockquote class="lw-text">${escapeHtml(t.text)}</blockquote>
<figcaption class="lw-author">
${avatar ? `<img class="lw-avatar" src="${escapeHtml(avatar)}" alt="" loading="lazy" width="40" height="40">` : `<span class="lw-avatar lw-initials" aria-hidden="true">${escapeHtml(initials(t.authorName))}</span>`}
<span class="lw-who"><span class="lw-name">${escapeHtml(t.authorName)}</span>${meta ? `<span class="lw-meta">${meta}</span>` : ""}</span>
${source ? `<a class="lw-source" href="${escapeHtml(source)}" target="_blank" rel="noopener nofollow ugc" aria-label="View original">↗</a>` : ""}
</figcaption>
</figure>`;
}

export interface RenderWallOptions {
  badge: boolean;
  /** Shown when there is nothing to display. */
  emptyText?: string;
}

/**
 * Renders a wall as plain HTML plus CSS. The same output is used by the public
 * wall page, the embed widget (inside Shadow DOM) and the static export, so
 * testimonials are always readable without JavaScript.
 */
export function renderWall(
  testimonials: PublicTestimonial[],
  settings: WallSettings,
  opts: RenderWallOptions,
): { html: string; css: string } {
  let items = sortForWall(testimonials);
  if (settings.onlyFavourites) items = items.filter((t) => t.favourite);
  if (settings.layout === "single") items = items.slice(0, 1);

  const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accent) ? settings.accent : DEFAULT_ACCENT;
  const body = items.length
    ? items.map((t) => renderCard(t, settings)).join("\n")
    : `<p class="lw-empty">${escapeHtml(opts.emptyText ?? "No testimonials yet.")}</p>`;

  const html = `<div class="lw-wall" data-layout="${settings.layout}" data-theme="${settings.theme}" style="--lw-accent:${accent}">
<div class="lw-items">
${body}
</div>
${opts.badge ? `<a class="lw-badge" href="${LAURELS_HOME}" target="_blank" rel="noopener">Made with <strong>Laurels</strong></a>` : ""}
</div>`;

  return { html, css: WALL_CSS };
}

export const WALL_CSS = `
.lw-wall{--lw-bg:transparent;--lw-card:#ffffff;--lw-text:#1f2328;--lw-muted:#656d76;--lw-border:#e6e3dc;
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--lw-text);background:var(--lw-bg);
  line-height:1.5;box-sizing:border-box}
.lw-wall *,.lw-wall *::before,.lw-wall *::after{box-sizing:inherit}
.lw-wall[data-theme="dark"]{--lw-card:#1c1f24;--lw-text:#e9e7e2;--lw-muted:#9aa1a9;--lw-border:#2f343b}
.lw-items{display:block}
.lw-wall[data-layout="grid"] .lw-items{columns:3 280px;column-gap:16px}
.lw-wall[data-layout="grid"] .lw-card{break-inside:avoid;margin:0 0 16px}
.lw-wall[data-layout="carousel"] .lw-items{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:8px}
.lw-wall[data-layout="carousel"] .lw-card{flex:0 0 min(340px,85%);scroll-snap-align:start;margin:0}
.lw-wall[data-layout="single"] .lw-items{max-width:640px;margin:0 auto}
.lw-wall[data-layout="single"] .lw-card{margin:0;padding:28px}
.lw-wall[data-layout="single"] .lw-text{font-size:1.2rem}
.lw-card{background:var(--lw-card);border:1px solid var(--lw-border);border-radius:14px;padding:20px;
  display:flex;flex-direction:column;gap:12px}
.lw-stars{color:var(--lw-accent);letter-spacing:2px;font-size:15px}
.lw-stars-off{color:var(--lw-border)}
.lw-text{margin:0;white-space:pre-line;overflow-wrap:anywhere}
.lw-video{position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#000}
.lw-video iframe,.lw-video video{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:contain;background:#000}
.lw-author{display:flex;align-items:center;gap:10px;margin:0}
.lw-avatar{width:40px;height:40px;border-radius:50%;object-fit:cover;flex:none}
.lw-initials{display:inline-flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;
  background:var(--lw-accent);color:#fff}
.lw-who{display:flex;flex-direction:column;min-width:0;flex:1}
.lw-name{font-weight:600}
.lw-meta{color:var(--lw-muted);font-size:.875rem}
.lw-source{color:var(--lw-muted);text-decoration:none;font-size:1.1rem}
.lw-source:hover{color:var(--lw-accent)}
.lw-empty{color:var(--lw-muted);text-align:center;padding:24px}
.lw-badge{display:inline-block;margin-top:12px;font-size:12px;color:var(--lw-muted);text-decoration:none}
.lw-badge:hover{color:var(--lw-accent)}
`;
