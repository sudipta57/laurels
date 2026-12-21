import { DEFAULT_ACCENT, readableOn } from "./brand.ts";
import type { PublicTestimonial, WallLayout, WallSettings } from "./schemas.ts";
import { SOURCE_ICONS, sourceFor } from "./source-icons.ts";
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

/** The person's photo over their initials, so a missing, broken or blank photo still shows something. */
function renderAvatar(t: PublicTestimonial): string {
  const photo = [t.authorAvatarUrl, t.gravatarUrl].find((u) => isSafeMediaUrl(u));
  return `<span class="lw-avatar" aria-hidden="true"><span class="lw-initials">${escapeHtml(initials(t.authorName))}</span>${photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" width="44" height="44">` : ""}</span>`;
}

/** Escapes the text and marks the highlighted phrases (each one where it first appears). */
export function highlightText(text: string, phrases: readonly string[] | undefined): string {
  const ranges: [number, number][] = [];
  for (const phrase of phrases ?? []) {
    if (!phrase.trim()) continue;
    const at = text.indexOf(phrase);
    if (at < 0) continue;
    const end = at + phrase.length;
    if (ranges.some(([a, b]) => at < b && end > a)) continue;
    ranges.push([at, end]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let out = "";
  let pos = 0;
  for (const [a, b] of ranges) {
    out += `${escapeHtml(text.slice(pos, a))}<mark class="lw-hl">${escapeHtml(text.slice(a, b))}</mark>`;
    pos = b;
  }
  return out + escapeHtml(text.slice(pos));
}

/** A chip (X, LinkedIn, G2… or a plain link arrow) linking to where the testimonial was first posted. */
function renderSource(raw: string | null): string {
  const url = safeHttpsUrl(raw);
  if (!url) return "";
  const { key, name, label } = sourceFor(url);
  const l = escapeHtml(label);
  return `<a class="lw-source" href="${escapeHtml(url)}" target="_blank" rel="noopener nofollow ugc" aria-label="${l}" title="${l}"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path fill="currentColor" d="${SOURCE_ICONS[key].path}"/></svg>${name ? `<span aria-hidden="true">${escapeHtml(name)}</span>` : ""}</a>`;
}

function quoteHtml(t: PublicTestimonial, s: WallSettings): string {
  return highlightText(t.text, s.showHighlights ? t.highlights : undefined);
}

function metaText(t: PublicTestimonial, sep = " · "): string {
  return [t.authorRole, t.authorCompany].filter(Boolean).map(escapeHtml).join(sep);
}

function renderAuthor(t: PublicTestimonial): string {
  const meta = metaText(t);
  return `<figcaption class="lw-author">
${renderAvatar(t)}
<span class="lw-who"><span class="lw-name">${escapeHtml(t.authorName)}</span>${meta ? `<span class="lw-meta">${meta}</span>` : ""}</span>
</figcaption>`;
}

function renderCard(t: PublicTestimonial, s: WallSettings): string {
  const video = parseVideoUrl(t.videoUrl);
  const videoFile = !video && isVideoFileUrl(t.videoUrl) ? t.videoUrl : null;
  const stars = s.showRating && t.rating ? renderStars(t.rating) : "";
  const source = s.showSource ? renderSource(t.sourceUrl) : "";

  return `<figure class="lw-card">
${stars || source ? `<div class="lw-card-top">${stars || "<span></span>"}${source}</div>` : ""}
${video ? `<div class="lw-video"><iframe src="${escapeHtml(videoEmbedUrl(video))}" title="Video testimonial from ${escapeHtml(t.authorName)}" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe></div>` : ""}
${videoFile ? `<div class="lw-video"><video src="${escapeHtml(videoFile)}" controls playsinline preload="metadata" aria-label="Video testimonial from ${escapeHtml(t.authorName)}"></video></div>` : ""}
<blockquote class="lw-text">${quoteHtml(t, s)}</blockquote>
${renderAuthor(t)}
</figure>`;
}

export interface RenderWallOptions {
  badge: boolean;
  /** Shown when there is nothing to display. */
  emptyText?: string;
}

interface LayoutContext {
  opts: RenderWallOptions;
}

type LayoutRenderer = (items: PublicTestimonial[], s: WallSettings, ctx: LayoutContext) => string;

const cards: LayoutRenderer = (items, s) => `<div class="lw-items">\n${items.map((t) => renderCard(t, s)).join("\n")}\n</div>`;

/** Each template's markup. Templates without their own entry show cards. */
const LAYOUTS: Partial<Record<WallLayout, LayoutRenderer>> = {
  single: (items, s, ctx) => cards(items.slice(0, 1), s, ctx),
};

/**
 * Renders a wall as plain HTML plus CSS. The same output is used by the public
 * wall page, the embed widget (inside Shadow DOM) and the static export, so
 * testimonials are always readable without JavaScript.
 *
 * Testimonials show in the order given: choose them first with selectForWall().
 */
export function renderWall(
  testimonials: PublicTestimonial[],
  settings: WallSettings,
  opts: RenderWallOptions,
): { html: string; css: string } {
  const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accent) ? settings.accent : DEFAULT_ACCENT;
  const render = LAYOUTS[settings.layout] ?? cards;
  const body = testimonials.length
    ? render(testimonials, settings, { opts })
    : `<p class="lw-empty">${escapeHtml(opts.emptyText ?? "No testimonials yet.")}</p>`;

  const html = `<div class="lw-wall" data-layout="${settings.layout}" data-theme="${settings.theme}" style="--lw-accent:${accent};--lw-accent-ink:${readableOn(accent)}">
${body}
${opts.badge ? `<a class="lw-badge" href="${LAURELS_HOME}" target="_blank" rel="noopener">Made with <strong>Laurels</strong></a>` : ""}
</div>`;

  return { html, css: WALL_CSS };
}

const QUOTE_FONT = `var(--lw-quote-font,"Laurels Serif","Instrument Serif",Georgia,serif)`;
const DISPLAY_FONT = `var(--lw-display-font,"Laurels Display","Bricolage Grotesque",var(--lw-font,inherit))`;

const BASE_CSS = `
.lw-wall{--lw-bg:transparent;--lw-card:#FBF9F6;--lw-soft:#F3EEE8;--lw-text:#101614;--lw-body:#3A423F;--lw-muted:#545B58;--lw-border:#EDE7DF;--lw-chip:#D9D0C4;
  --lw-star:#F05A36;--lw-star-off:#EADFD8;--lw-hl-bg:rgba(255,104,69,.30);--lw-ring:#fff;
  font-family:var(--lw-font,inherit);color:var(--lw-text);background:var(--lw-bg);line-height:1.55;box-sizing:border-box;-webkit-font-smoothing:antialiased}
.lw-wall *,.lw-wall *::before,.lw-wall *::after{box-sizing:inherit}
.lw-wall[data-theme="dark"]{--lw-card:#18223D;--lw-soft:#1D2B4F;--lw-text:#F3EEE8;--lw-body:#D5DCEA;--lw-muted:#B9C4DA;--lw-border:#2A3A60;--lw-chip:#3A4B75;
  --lw-star:#FF8A6E;--lw-star-off:#33436A;--lw-hl-bg:rgba(255,138,110,.34);--lw-ring:#121C36}
.lw-card{background:var(--lw-card);border:1px solid var(--lw-border);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:12px}
.lw-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:20px}
.lw-stars{color:var(--lw-star);letter-spacing:2px;font-size:15px;line-height:1}
.lw-stars-off{color:var(--lw-star-off)}
.lw-text{margin:0;white-space:pre-line;overflow-wrap:anywhere;font-size:.9375rem;line-height:1.55}
.lw-video{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#000}
.lw-video iframe,.lw-video video{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:contain;background:#000}
.lw-author{display:flex;align-items:center;gap:10px;margin:0}
.lw-avatar{position:relative;width:36px;height:36px;border-radius:50%;overflow:hidden;flex:none;display:inline-block;
  background:var(--lw-accent);color:var(--lw-accent-ink,#fff)}
.lw-initials{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;line-height:1}
.lw-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border:0}
.lw-hl{color:inherit;background:linear-gradient(180deg,transparent 56%,var(--lw-hl-bg) 56%);padding:0 .1em;
  -webkit-box-decoration-break:clone;box-decoration-break:clone}
.lw-who{display:flex;flex-direction:column;min-width:0;flex:1;line-height:1.3;font-size:.875rem}
.lw-name{font-weight:600}
.lw-meta{color:var(--lw-muted);font-size:.8125rem}
.lw-source{display:inline-flex;align-items:center;gap:5px;flex:none;color:var(--lw-muted);text-decoration:none;font-size:11px;font-weight:700;line-height:1;
  border:1px solid var(--lw-chip);border-radius:6px;padding:3px 6px}
.lw-source:hover,.lw-source:focus-visible{color:var(--lw-text);border-color:var(--lw-muted)}
.lw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
.lw-empty{color:var(--lw-muted);text-align:center;padding:32px;border:1.5px dashed var(--lw-border);border-radius:20px}
.lw-badge{display:inline-flex;align-items:center;gap:6px;margin-top:14px;font-size:12px;color:var(--lw-muted);text-decoration:none}
.lw-badge:hover{color:var(--lw-accent)}
`;

const CARD_LAYOUTS_CSS = `
.lw-wall[data-layout="grid"] .lw-items{columns:4 240px;column-gap:16px}
.lw-wall[data-layout="grid"] .lw-card{break-inside:avoid;margin:0 0 16px}
.lw-wall[data-layout="carousel"] .lw-items{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 14px;scrollbar-width:thin}
.lw-wall[data-layout="carousel"] .lw-card{flex:0 0 min(320px,85%);scroll-snap-align:start}
.lw-wall[data-layout="single"] .lw-items{max-width:720px;margin:0 auto}
.lw-wall[data-layout="single"] .lw-card{padding:32px;gap:18px}
.lw-wall[data-layout="single"] .lw-text{font-family:${QUOTE_FONT};font-style:italic;font-size:1.6rem;line-height:1.3}
.lw-wall[data-layout="single"] .lw-avatar{width:44px;height:44px}
`;

export const WALL_CSS = BASE_CSS + CARD_LAYOUTS_CSS;

export interface RatingSummary {
  /** Testimonials on the wall. */
  count: number;
  /** How many of them carry a star rating. */
  rated: number;
  /** Average of the ratings, one decimal, or null when none are rated. */
  average: number | null;
}

export function ratingSummary(items: PublicTestimonial[]): RatingSummary {
  const ratings = items.map((t) => t.rating).filter((r): r is number => typeof r === "number" && r >= 1 && r <= 5);
  const average = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;
  return { count: items.length, rated: ratings.length, average };
}
