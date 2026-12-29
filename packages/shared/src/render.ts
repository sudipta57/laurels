import { DEFAULT_ACCENT, readableOn } from "./brand.ts";
import { iconCssUrl, iconSvg } from "./icons.ts";
import type { PublicTestimonial, WallLayout, WallSettings } from "./schemas.ts";
import { SOURCE_ICONS, sourceFor } from "./source-icons.ts";
import { isSafeMediaUrl, isVideoFileUrl } from "./uploads.ts";
import { parseVideoUrl, videoEmbedUrl } from "./video.ts";

/** Where "Made with Laurels" links go: the hosted version's address. */
export const LAURELS_HOME = "https://laurels.codewithsudipta.com";

/** The Lucide star, drawn in the star colour through a CSS mask. */
const STAR_MASK = iconCssUrl("star", { filled: true, strokeWidth: 1.5 });

/** Shown with every testimonial given for a reward (Google and the FTC require it), and a shorter form for small spaces. */
export const REWARD_LABEL = "Got a thank-you reward";
export const REWARD_LABEL_SHORT = "Got a reward";
/** Under summaries (rating badge, avatar strip, wall page rating) that include rewarded testimonials. */
export const REWARD_NOTE = "Some reviewers got a thank-you reward.";

/** Shown instead of the name on anonymous testimonials. */
export const ANONYMOUS_NAME = "Verified customer";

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

/** Five stars, the first `on` of them filled in. Each star is a span the stylesheet draws, so a wall stays small. */
function starRow(on = 5): string {
  return Array.from({ length: 5 }, (_, i) => `<span class="lw-star${i < on ? "" : " lw-star-off"}"></span>`).join("");
}

function renderStars(rating: number): string {
  const r = Math.max(0, Math.min(5, Math.round(rating)));
  return `<div class="lw-stars" role="img" aria-label="${r} out of 5 stars">${starRow(r)}</div>`;
}

/** One of four tints for initials, always the same for the same name. */
function tint(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 4;
}

/** The person's photo over their initials, so a missing, broken or blank photo still shows something. */
function renderAvatar(t: PublicTestimonial): string {
  const photo = [t.authorAvatarUrl, t.gravatarUrl].find((u) => isSafeMediaUrl(u));
  return `<span class="lw-avatar lw-t${tint(t.authorName)}" aria-hidden="true"><span class="lw-initials">${escapeHtml(initials(t.authorName))}</span>${photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" width="44" height="44">` : ""}</span>`;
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
  return `<a class="lw-source" href="${escapeHtml(url)}" target="_blank" rel="noopener nofollow ugc" aria-label="${l}" title="${l}"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path fill="currentColor" d="${SOURCE_ICONS[key].path}"/></svg>${name && key !== "x" ? `<span aria-hidden="true">${escapeHtml(name)}</span>` : ""}</a>`;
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

/** The disclosure for a rewarded testimonial. */
function rewardLine(t: PublicTestimonial, short = false): string {
  return t.rewarded ? `<p class="lw-reward">${short ? REWARD_LABEL_SHORT : REWARD_LABEL}</p>` : "";
}

/** The note under a summary that counts rewarded testimonials. */
function rewardNote(items: PublicTestimonial[]): string {
  return items.some((t) => t.rewarded) ? `<p class="lw-reward-note">${REWARD_NOTE}</p>` : "";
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
${rewardLine(t)}
</figure>`;
}

/** A short version of the words: the first highlighted phrase, or the start of the text cut at a word. */
export function shortQuote(t: Pick<PublicTestimonial, "text" | "highlights">, max: number, useHighlights = true): string {
  const phrase = useHighlights ? t.highlights?.find((p) => p.trim() && t.text.includes(p)) : undefined;
  const text = (phrase ?? t.text).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, "")}…`;
}

function pill(t: PublicTestimonial, s: WallSettings, repeat: boolean): string {
  // The reward tag sits outside the text, so cutting a long quote short never hides it.
  const reward = t.rewarded ? `<span class="lw-pill-tag">${REWARD_LABEL_SHORT}</span>` : "";
  return `<li class="lw-pill"${repeat ? ' aria-hidden="true"' : ""}>${renderAvatar(t)}<span class="lw-pill-text">“${escapeHtml(shortQuote(t, 90, s.showHighlights))}”</span>${reward}<span class="lw-sr"> (${escapeHtml(t.authorName)})</span></li>`;
}

/** One or two strips of short quotes that scroll sideways. Without motion they become a strip you can scroll. */
const marquee: LayoutRenderer = (items, s) => {
  const rows = items.length >= 8 ? [items.filter((_, i) => i % 2 === 0), items.filter((_, i) => i % 2 === 1)] : [items];
  const strips = rows.map((row, r) => {
    // Repeat short rows so the strip is wider than the screen, then run it twice for a seamless loop.
    const copies = Math.max(1, Math.ceil(6 / row.length));
    const set = (hide: boolean) => Array.from({ length: copies }, (_, c) => row.map((t) => pill(t, s, hide || c > 0)).join("")).join("");
    const seconds = Math.max(24, row.length * copies * 5);
    return `<div class="lw-track${r ? " lw-reverse" : ""}" style="--lw-dur:${seconds}s"><ul class="lw-row">${set(false)}</ul><ul class="lw-row" aria-hidden="true">${set(true)}</ul></div>`;
  });
  return `<div class="lw-marquee">${strips.join("")}</div>`;
};

/** The words for a big quote: all of them when short, else the sentence with the highlight, else the start. */
function heroText(t: PublicTestimonial, s: WallSettings, max = 260): string {
  const phrases = s.showHighlights ? t.highlights : undefined;
  if (t.text.length <= max) return highlightText(t.text, phrases);
  const phrase = phrases?.find((p) => p.trim() && t.text.includes(p));
  const sentence = phrase && t.text.split(/(?<=[.!?])\s+/).find((x) => x.includes(phrase) && x.length <= max);
  return highlightText(sentence || shortQuote({ text: t.text }, max), phrases);
}

/** One big quote, for the top of a page. Shows the first testimonial. */
const hero: LayoutRenderer = (items, s) => {
  const t = items[0]!;
  const quote = heroText(t, s);
  const meta = metaText(t, ", ");
  const long = quote.length > 150 ? " lw-long" : "";
  return `<figure class="lw-hero${long}">
<blockquote class="lw-hero-text">“${quote}”</blockquote>
<figcaption class="lw-hero-by"><b>${escapeHtml(t.authorName)}</b>${meta ? ` · ${meta}` : ""}${t.rewarded ? ` · ${REWARD_LABEL}` : ""}</figcaption>
</figure>`;
};

/** Short, punchy quotes in a grid: each shows its highlighted phrase, or the start of the text. */
const quotes: LayoutRenderer = (items, s) =>
  `<div class="lw-pqs">${items
    .map(
      (t) => `<figure class="lw-pq">
<blockquote class="lw-pq-text">“${escapeHtml(shortQuote(t, 160, s.showHighlights))}”</blockquote>
${renderAuthor(t)}
${rewardLine(t)}
</figure>`,
    )
    .join("\n")}</div>`;

/** Stars filled to the exact average, for example 4.6. */
function starMeter(average: number): string {
  const pct = Math.round((Math.max(0, Math.min(5, average)) / 5) * 1000) / 10;
  return `<span class="lw-meter" role="img" aria-label="${average.toFixed(1)} out of 5 stars"><span class="lw-meter-off" aria-hidden="true">${starRow(0)}</span><span class="lw-meter-on" style="width:${pct}%" aria-hidden="true">${starRow()}</span></span>`;
}

function captionText(s: WallSettings, fallback: string, count: number): string {
  return escapeHtml((s.caption || fallback).replaceAll("{count}", count.toLocaleString("en-US")));
}

/** A link to the wall page when there is one, else a plain box. */
function linkOrBox(cls: string, inner: string, ctx: LayoutContext): string {
  const url = ctx.opts.wallUrl ? safeHttpsUrl(ctx.opts.wallUrl) ?? (isSafeMediaUrl(ctx.opts.wallUrl) ? ctx.opts.wallUrl : null) : null;
  return url
    ? `<a class="${cls}" href="${escapeHtml(url)}" target="_blank" rel="noopener">${inner}</a>`
    : `<div class="${cls}">${inner}</div>`;
}

/** "4.9", five stars, "from 120 testimonials". */
const badge: LayoutRenderer = (items, s, ctx) => {
  const { count, average } = ratingSummary(items);
  const many = count === 1 ? "testimonial" : "testimonials";
  const inner =
    average !== null
      ? `<b class="lw-rating-num">${average.toFixed(1)}</b><span class="lw-rating-side">${starMeter(average)}<span class="lw-rating-n">${captionText(s, `from {count} ${many}`, count)}</span></span>`
      : `<b class="lw-rating-num">${count.toLocaleString("en-US")}</b><span class="lw-rating-n">${captionText(s, many, count)}</span>`;
  return linkOrBox("lw-rating", inner, ctx) + rewardNote(items);
};

/** Overlapping photos, "+N", and a line of praise with the average rating. */
const avatars: LayoutRenderer = (items, s, ctx) => {
  const { count, average } = ratingSummary(items);
  const rank = (t: PublicTestimonial) => (isSafeMediaUrl(t.authorAvatarUrl) ? 0 : isSafeMediaUrl(t.gravatarUrl) ? 1 : 2);
  const faces = [...items].sort((a, b) => rank(a) - rank(b)).slice(0, count > 5 ? 4 : 5);
  const more = count - faces.length;
  const moreText = more > 999 ? `${Math.floor(more / 1000)}k` : String(more);
  const stars = average !== null && s.showRating ? ` <span class="lw-dot">·</span> ${starMeter(average)}` : "";
  const inner = `<span class="lw-faces">${faces.map(renderAvatar).join("")}${more > 0 ? `<span class="lw-avatar lw-more" aria-hidden="true">+${moreText}</span>` : ""}</span>
<span class="lw-strip-caption"><b>${captionText(s, "Loved by our customers", count)}</b>${stars}</span>
<span class="lw-sr">${count} testimonials</span>`;
  return linkOrBox("lw-strip", inner, ctx) + rewardNote(items);
};

/** The companies people work at, as wordmarks. */
const logos: LayoutRenderer = (items, s, ctx) => {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const t of items) {
    const name = t.authorCompany?.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
    if (names.length === 12) break;
  }
  if (!names.length) return `<p class="lw-empty">${escapeHtml(ctx.opts.emptyText ?? "No company names yet.")}</p>`;
  return `<div class="lw-logos">
<p class="lw-logos-label">${captionText(s, "Trusted by people at", items.length)}</p>
<ul class="lw-logo-row">${names.map((n) => `<li class="lw-logo">${escapeHtml(n)}</li>`).join("")}</ul>
</div>`;
};

/** "Marco Rossi" → "Marco R.", for small popups on product pages. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (name === ANONYMOUS_NAME || parts.length < 2) return name.trim();
  return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
}

/** How long each toast stays, in seconds, and the wait before the first. */
const TOAST_SECONDS = 7;
const TOAST_DELAY = 2;

/** Keyframes that show toast i of n during its own slice of the cycle. */
function toastKeyframes(n: number): string {
  const pct = (sec: number) => `${Math.round((sec / (n * TOAST_SECONDS)) * 10000) / 100}%`;
  return `@keyframes lw-toast-${n}{0%{opacity:0;transform:translateY(12px);visibility:visible}${pct(0.5)}{opacity:1;transform:none}${pct(TOAST_SECONDS - 0.5)}{opacity:1;transform:none}${pct(TOAST_SECONDS)}{opacity:0;transform:translateY(12px);visibility:hidden}100%{opacity:0;visibility:hidden}}`;
}

/**
 * Small popups in a corner of the page, one at a time. Floating and cycling happen
 * only inside the embed widget (opts.float); elsewhere they show as a plain stack.
 */
const toast: LayoutRenderer = (items, s, ctx) => {
  const list = items.slice(0, 10);
  const n = list.length;
  const close = ctx.opts.float ? `<button type="button" class="lw-toast-close" data-lw-close aria-label="Close testimonials">${iconSvg("close", { size: "18px" })}</button>` : "";
  const toasts = list
    .map(
      (t, i) => `<figure class="lw-toast" style="--lw-i:${i}">
${renderAvatar(t)}
<div class="lw-toast-body"><div class="lw-toast-head"><b>${escapeHtml(shortName(t.authorName))}</b>${s.showRating && t.rating ? renderStars(t.rating) : ""}</div><blockquote class="lw-toast-text">“${escapeHtml(shortQuote(t, 110, s.showHighlights))}”</blockquote>${rewardLine(t, true)}</div>
${close}</figure>`,
    )
    .join("\n");
  if (!ctx.opts.float) return `<div class="lw-toasts">${toasts}</div>`;
  const motion = n > 1 ? `<style>${toastKeyframes(n)}.lw-toasts .lw-toast{animation:lw-toast-${n} ${n * TOAST_SECONDS}s linear calc(${TOAST_DELAY}s + var(--lw-i) * ${TOAST_SECONDS}s) infinite both}</style>` : "";
  return `<div class="lw-toasts" data-count="${n}">${motion}${toasts}</div>`;
};

export interface RenderWallOptions {
  badge: boolean;
  /** Shown when there is nothing to display. */
  emptyText?: string;
  /** The public wall page. The rating badge and avatar strip link to it. */
  wallUrl?: string;
  /** Inside the embed widget: the toast template floats in the corner of the page. */
  float?: boolean;
}

interface LayoutContext {
  opts: RenderWallOptions;
}

type LayoutRenderer = (items: PublicTestimonial[], s: WallSettings, ctx: LayoutContext) => string;

const cards: LayoutRenderer = (items, s) => `<div class="lw-items">\n${items.map((t) => renderCard(t, s)).join("\n")}\n</div>`;

/** Each template's markup. Templates without their own entry show cards. */
const LAYOUTS: Partial<Record<WallLayout, LayoutRenderer>> = {
  single: (items, s, ctx) => cards(items.slice(0, 1), s, ctx),
  marquee,
  hero,
  quotes,
  badge,
  avatars,
  logos,
  toast,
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
  const float = !!opts.float && settings.layout === "toast";
  // A popup with nothing to say shouldn't appear at all.
  if (float && !testimonials.length) return { html: "", css: WALL_CSS };
  const render = LAYOUTS[settings.layout] ?? cards;
  const body = testimonials.length
    ? render(testimonials, settings, { opts })
    : `<p class="lw-empty">${escapeHtml(opts.emptyText ?? "No testimonials yet.")}</p>`;

  const html = `<div class="lw-wall" data-layout="${settings.layout}" data-theme="${settings.theme}"${float ? " data-float" : ""} style="--lw-accent:${accent};--lw-accent-ink:${readableOn(accent)}">
${body}
${opts.badge ? `<a class="lw-badge" href="${LAURELS_HOME}" target="_blank" rel="noopener">Made with <strong>Laurels</strong></a>` : ""}
</div>`;

  return { html, css: WALL_CSS };
}

/** Templates that use the Laurels display or quote font (the widget loads them only for these). */
export function usesBrandFonts(layout: WallLayout): boolean {
  return ["single", "hero", "quotes", "badge", "logos"].includes(layout);
}

const QUOTE_FONT = `var(--lw-quote-font,"Laurels Serif","Instrument Serif",Georgia,serif)`;
// No "inherit" here: it is not allowed inside a list of fonts, and would void the whole rule.
const DISPLAY_FONT = `var(--lw-display-font,"Laurels Display","Bricolage Grotesque",system-ui,sans-serif)`;

const BASE_CSS = `
.lw-wall{--lw-bg:transparent;--lw-card:#FBF9F6;--lw-soft:#F3EEE8;--lw-text:#101614;--lw-body:#3A423F;--lw-muted:#545B58;--lw-border:#EDE7DF;--lw-chip:#D9D0C4;
  --lw-star:#F05A36;--lw-star-off:#EADFD8;--lw-hl-bg:rgba(255,104,69,.30);--lw-ring:#fff;
  font-family:var(--lw-font,inherit);color:var(--lw-text);background:var(--lw-bg);line-height:1.55;box-sizing:border-box;-webkit-font-smoothing:antialiased}
.lw-wall *,.lw-wall *::before,.lw-wall *::after{box-sizing:inherit}
.lw-wall[data-theme="dark"]{--lw-card:#18223D;--lw-soft:#1D2B4F;--lw-text:#F3EEE8;--lw-body:#D5DCEA;--lw-muted:#B9C4DA;--lw-border:#2A3A60;--lw-chip:#3A4B75;
  --lw-star:#FF8A6E;--lw-star-off:#33436A;--lw-hl-bg:rgba(255,138,110,.34);--lw-ring:#121C36}
.lw-card{margin:0;background:var(--lw-card);border:1px solid var(--lw-border);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:12px}
.lw-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:20px}
.lw-stars{display:flex;gap:2px;color:var(--lw-star);font-size:15px;line-height:1}
.lw-star{display:inline-block;flex:none;width:1em;height:1em;background:currentColor;-webkit-mask:${STAR_MASK} center/contain no-repeat;mask:${STAR_MASK} center/contain no-repeat}
.lw-star-off{color:var(--lw-star-off)}
@media (forced-colors:active){.lw-star{forced-color-adjust:none;background:CanvasText}.lw-star-off{background:GrayText}}
.lw-text{margin:0;white-space:pre-line;overflow-wrap:anywhere;font-size:.9375rem;line-height:1.55}
.lw-video{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#000}
.lw-video iframe,.lw-video video{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:contain;background:#000}
.lw-author{display:flex;align-items:center;gap:10px;margin:0}
.lw-avatar{position:relative;width:36px;height:36px;border-radius:50%;overflow:hidden;flex:none;display:inline-block;
  background:var(--lw-accent);color:var(--lw-accent-ink,#fff)}
.lw-t1{background:#FF6845;color:#101614}
.lw-t2{background:#C9BBA8;color:#101614}
.lw-t3{background:#101614;color:#fff}
.lw-wall[data-theme="dark"] .lw-t0{box-shadow:inset 0 0 0 1.5px rgba(243,238,232,.35)}
.lw-wall[data-theme="dark"] .lw-t3{background:#F3EEE8;color:#101614}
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
.lw-reward{margin:0;font-size:.75rem;color:var(--lw-muted)}
.lw-reward::before{content:"";display:inline-block;width:.5em;height:.5em;margin-right:.45em;border-radius:50%;background:var(--lw-star);vertical-align:.08em}
.lw-reward-note{margin:8px 0 0;font-size:.75rem;color:var(--lw-muted)}
.lw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
.lw-empty{color:var(--lw-muted);text-align:center;padding:32px;border:1.5px dashed var(--lw-border);border-radius:20px}
.lw-badge{display:flex;width:fit-content;align-items:center;gap:6px;margin-top:14px;font-size:12px;color:var(--lw-muted);text-decoration:none}
.lw-badge:hover{color:var(--lw-accent)}
`;

const CARD_LAYOUTS_CSS = `
.lw-wall[data-layout="grid"] .lw-items{columns:4 240px;column-gap:16px}
.lw-wall[data-layout="grid"] .lw-card{break-inside:avoid;margin:0 0 16px}
.lw-wall[data-layout="carousel"] .lw-items{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 14px;scrollbar-width:thin}
.lw-wall[data-layout="carousel"] .lw-card{flex:0 0 min(320px,85%);scroll-snap-align:start}
.lw-wall[data-layout="list"] .lw-items{display:flex;flex-direction:column;gap:12px;max-width:680px}
.lw-wall[data-layout="single"] .lw-items{max-width:720px;margin:0 auto}
.lw-wall[data-layout="single"] .lw-card{padding:32px;gap:18px}
.lw-wall[data-layout="single"] .lw-text{font-family:${QUOTE_FONT};font-style:italic;font-size:1.6rem;line-height:1.3}
.lw-wall[data-layout="single"] .lw-avatar{width:44px;height:44px}
`;

const MARQUEE_CSS = `
.lw-marquee{display:flex;flex-direction:column;gap:14px;overflow:hidden;padding:4px 0;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 5%,#000 95%,transparent);mask-image:linear-gradient(90deg,transparent,#000 5%,#000 95%,transparent)}
.lw-track{display:flex;width:max-content;animation:lw-scroll var(--lw-dur,40s) linear infinite}
.lw-reverse{animation-direction:reverse}
.lw-marquee:hover .lw-track,.lw-marquee:focus-within .lw-track{animation-play-state:paused}
.lw-row{display:flex;gap:16px;margin:0;padding:0 16px 0 0;list-style:none}
.lw-pill{flex:none;display:flex;align-items:center;gap:10px;max-width:min(520px,80vw);background:var(--lw-soft);color:var(--lw-text);
  border-radius:999px;padding:8px 18px 8px 8px;font-size:.875rem;line-height:1.3}
.lw-pill .lw-avatar{width:32px;height:32px}
.lw-pill .lw-initials{font-size:12px}
.lw-pill-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lw-pill-tag{flex:none;font-size:.7rem;font-weight:600;color:var(--lw-muted);border:1px solid var(--lw-chip);border-radius:999px;padding:2px 7px}
@keyframes lw-scroll{to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){
  .lw-track{animation:none}
  .lw-marquee{overflow-x:auto;-webkit-mask-image:none;mask-image:none}
  .lw-row[aria-hidden],.lw-pill[aria-hidden]{display:none}
}
`;

const HERO_CSS = `
.lw-hero{margin:0;border-radius:24px;padding:clamp(28px,5vw,44px) clamp(24px,6vw,56px);background:var(--lw-soft);color:var(--lw-text);
  display:flex;flex-direction:column;gap:18px}
.lw-wall[data-theme="dark"] .lw-hero{background:#121C36}
.lw-hero-text{margin:0;max-width:960px;font-family:${QUOTE_FONT};font-style:italic;font-weight:400;font-size:clamp(1.75rem,4vw,2.5rem);line-height:1.15;overflow-wrap:anywhere}
.lw-hero.lw-long .lw-hero-text{font-size:clamp(1.4rem,3vw,1.9rem);line-height:1.22}
.lw-hero .lw-hl{background:#FF6845;color:#101614;font-family:var(--lw-font,inherit);font-style:normal;font-weight:600;font-size:.8em;
  padding:0 .22em;border-radius:8px}
.lw-hero-by{font-size:.95rem;color:var(--lw-muted)}
.lw-hero-by b{color:var(--lw-text)}
`;

const QUOTES_CSS = `
.lw-pqs{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:32px 28px}
.lw-pq{margin:0;padding-top:16px;border-top:2px solid var(--lw-star);display:flex;flex-direction:column;justify-content:space-between;gap:16px}
.lw-pq-text{margin:0;font-family:${QUOTE_FONT};font-style:italic;font-size:1.55rem;line-height:1.2;overflow-wrap:anywhere}
`;

const SUMMARY_CSS = `
.lw-meter{position:relative;display:inline-block;width:max-content;max-width:100%;line-height:1;font-size:15px;vertical-align:middle}
.lw-meter-off,.lw-meter-on{display:flex;gap:2px}
.lw-meter-on{position:absolute;left:0;top:0;bottom:0;overflow:hidden;color:var(--lw-star)}
a.lw-rating,a.lw-strip{text-decoration:none;color:inherit}
.lw-rating{display:inline-flex;align-items:center;gap:14px;padding:14px 18px;border-radius:16px;background:var(--lw-soft);color:var(--lw-text)}
a.lw-rating:hover,a.lw-rating:focus-visible{box-shadow:inset 0 0 0 1.5px var(--lw-chip)}
.lw-rating-num{font-family:${DISPLAY_FONT};font-weight:800;font-size:2.25rem;line-height:1;letter-spacing:-.02em}
.lw-rating-side{display:flex;flex-direction:column;gap:5px}
.lw-rating-n{font-size:.8125rem;color:var(--lw-body)}
.lw-strip{display:inline-flex;flex-direction:column;align-items:center;gap:10px}
.lw-faces{display:flex}
.lw-faces .lw-avatar{width:44px;height:44px;box-shadow:0 0 0 3px var(--lw-ring)}
.lw-faces .lw-avatar+.lw-avatar{margin-left:-9px}
.lw-more{display:inline-flex;align-items:center;justify-content:center;background:#101614;color:#fff;font-size:12px;font-weight:600}
.lw-wall[data-theme="dark"] .lw-more{background:#F3EEE8;color:#101614}
.lw-strip-caption{font-size:.875rem;color:var(--lw-body);display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center}
.lw-strip-caption b{color:var(--lw-text)}
.lw-logos{text-align:center}
.lw-logos-label{margin:0 0 14px;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--lw-muted)}
.lw-logo-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:14px 40px;margin:0;padding:0;list-style:none}
.lw-logo{font-family:${DISPLAY_FONT};font-weight:700;font-size:1.3rem;letter-spacing:-.02em;color:var(--lw-muted);white-space:nowrap}
`;

const TOAST_CSS = `
.lw-toasts{display:flex;flex-direction:column;gap:12px;max-width:380px}
.lw-toast{margin:0;display:flex;align-items:flex-start;gap:12px;padding:14px 16px 14px 14px;border-radius:16px;background:#fff;color:#101614;
  box-shadow:0 10px 30px rgba(16,22,20,.14),0 0 0 1px rgba(16,22,20,.04)}
.lw-wall[data-theme="dark"] .lw-toast{background:#1D2B4F;color:#F3EEE8;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.lw-toast .lw-avatar{width:40px;height:40px}
.lw-toast-body{min-width:0;font-size:.875rem;line-height:1.45}
.lw-toast-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lw-toast .lw-stars{font-size:13px;gap:1px}
.lw-toast-text{margin:2px 0 0;overflow-wrap:anywhere}
.lw-wall[data-float]{position:fixed;left:20px;bottom:20px;z-index:2147483000;width:min(380px,calc(100% - 40px))}
.lw-wall[data-float] .lw-toasts{display:grid}
.lw-wall[data-float] .lw-toast{grid-area:1/1;align-self:end;position:relative;padding-right:40px}
.lw-wall[data-float] .lw-toasts:hover .lw-toast{animation-play-state:paused}
.lw-wall[data-float] .lw-toasts[data-count="1"] .lw-toast,.lw-wall[data-float] .lw-badge{animation:lw-toast-in .5s ease-out ${TOAST_DELAY}s both}
@keyframes lw-toast-in{from{opacity:0;transform:translateY(12px)}}
.lw-wall[data-float] .lw-badge{margin-top:8px;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.9);color:#545B58}
.lw-toast-close{position:absolute;top:8px;right:8px;width:28px;height:28px;border:0;border-radius:50%;background:transparent;
  color:#545B58;padding:0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.lw-toast-close:hover,.lw-toast-close:focus-visible{background:rgba(127,127,127,.15);color:#101614}
.lw-wall[data-theme="dark"] .lw-toast-close{color:#B9C4DA}
@media (prefers-reduced-motion:reduce){
  .lw-wall[data-float] .lw-toast,.lw-wall[data-float] .lw-badge{animation:none!important}
  .lw-wall[data-float] .lw-toast:not(:first-of-type){display:none}
}
`;

export const WALL_CSS = BASE_CSS + CARD_LAYOUTS_CSS + MARQUEE_CSS + HERO_CSS + QUOTES_CSS + SUMMARY_CSS + TOAST_CSS;

export interface RatingSummary {
  /** Testimonials on the wall. */
  count: number;
  /** How many of them carry a star rating. */
  rated: number;
  /** Average of the ratings, one decimal, or null when none are rated. */
  average: number | null;
}

export function ratingSummary(items: Pick<PublicTestimonial, "rating">[]): RatingSummary {
  const ratings = items.map((t) => t.rating).filter((r): r is number => typeof r === "number" && r >= 1 && r <= 5);
  const average = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;
  return { count: items.length, rated: ratings.length, average };
}
