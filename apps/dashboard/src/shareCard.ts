import { BRAND, contrastRatio, isSafeMediaUrl, readableOn, REWARD_LABEL, type PublicTestimonial } from "@laurels/shared";
import { fitWords, markWords, pullQuote, quoted, type Fitted, type Line, type Measure, type Word } from "./cardLayout.ts";

/**
 * Image cards of one testimonial, to post on social media. Five designs in three sizes,
 * drawn in the browser so the server needs no fonts or image libraries.
 */

export const CARD_DESIGNS = [
  { id: "paper", name: "Paper" },
  { id: "bold", name: "Bold colour" },
  { id: "pull", name: "Pull quote" },
  { id: "framed", name: "Framed" },
  { id: "mark", name: "Big quote mark" },
] as const;
export type CardDesign = (typeof CARD_DESIGNS)[number]["id"];

export const CARD_SIZES = [
  { id: "landscape", w: 1200, h: 630, use: "X and LinkedIn posts" },
  { id: "square", w: 1080, h: 1080, use: "square posts" },
  { id: "story", w: 1080, h: 1920, use: "stories" },
] as const;
export type CardSize = (typeof CARD_SIZES)[number]["id"];

export type CardTestimonial = Pick<
  PublicTestimonial,
  "authorName" | "authorRole" | "authorCompany" | "authorAvatarUrl" | "text" | "rating" | "highlights" | "rewarded"
>;

export interface CardOptions {
  design: CardDesign;
  size: CardSize;
  /** The wall's accent colour. */
  accent: string;
  projectName: string;
  /** Add "Made with Laurels" under the project name. */
  badge: boolean;
}

const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const DISPLAY = '"Bricolage Grotesque", Inter, system-ui, sans-serif';
const SERIF = '"Instrument Serif", Georgia, serif';

const font = (weight: number, size: number, family: string, italic = false) => `${italic ? "italic " : ""}${weight} ${Math.round(size)}px ${family}`;

let fontsReady: Promise<unknown> | null = null;
/** The dashboard declares the brand fonts; a canvas only uses them once they have loaded. */
function loadFonts(): Promise<unknown> {
  fontsReady ??= Promise.all([
    document.fonts.load(font(500, 40, "Inter")),
    document.fonts.load(font(800, 40, '"Bricolage Grotesque"')),
    document.fonts.load(font(400, 40, '"Instrument Serif"', true)),
  ]).catch(() => undefined);
  return fontsReady;
}

/** The person's photo, if it can be drawn without tainting the canvas. */
function loadPhoto(url: string | null): Promise<HTMLImageElement | null> {
  if (!isSafeMediaUrl(url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => (clearTimeout(timer), resolve(img));
    img.onerror = () => (clearTimeout(timer), resolve(null));
    img.src = url!;
  });
}

/** Sizes for each format: padding and the base text size everything else is measured in. */
interface Spec {
  W: number;
  H: number;
  padX: number;
  padTop: number;
  padBottom: number;
  base: number;
}
type SizedSpec = Spec & { size: CardSize };

const SPECS: Record<CardSize, Spec> = {
  landscape: { W: 1200, H: 630, padX: 80, padTop: 60, padBottom: 52, base: 26 },
  square: { W: 1080, H: 1080, padX: 90, padTop: 96, padBottom: 80, base: 32 },
  story: { W: 1080, H: 1920, padX: 90, padTop: 220, padBottom: 140, base: 40 },
};

type Highlight = { kind: "marker"; color: string } | { kind: "text"; color: string } | { kind: "underline"; color: string };

interface Paragraph {
  fit: Fitted;
  family: string;
  weight: number;
  italic?: boolean;
  lineHeight: number;
  color: string;
  hl: Highlight;
}

type Ctx = CanvasRenderingContext2D;

const measurer = (ctx: Ctx, weight: number, family: string, italic = false) => (size: number): Measure => {
  const f = font(weight, size, family, italic);
  return (text) => {
    ctx.font = f;
    return ctx.measureText(text).width;
  };
};

function fitParagraph(
  ctx: Ctx,
  words: Word[],
  box: { width: number; height: number },
  style: Omit<Paragraph, "fit"> & { min: number; max: number },
): Paragraph {
  const fit = fitWords({ words, ...box, lineHeight: style.lineHeight, min: style.min, max: style.max, measureAt: measurer(ctx, style.weight, style.family, style.italic) });
  return { ...style, fit };
}

const heightOf = (p: Paragraph) => p.fit.lines.length * p.fit.size * p.lineHeight;

/** Draws wrapped lines, with highlighted words marked, from `top` down. */
function drawParagraph(ctx: Ctx, p: Paragraph, x: number, top: number) {
  const { size } = p.fit;
  ctx.font = font(p.weight, size, p.family, p.italic);
  ctx.textBaseline = "alphabetic";
  const space = ctx.measureText(" ").width;
  p.fit.lines.forEach((line: Line, i) => {
    const baseline = top + i * size * p.lineHeight + (size * p.lineHeight) / 2 + size * 0.32;
    // Where each piece goes, and the highlighted stretches (with the spaces between highlighted words).
    const pieces: { text: string; hl: boolean; x: number; w: number }[] = [];
    const runs: { x0: number; x1: number }[] = [];
    let cx = x;
    line.forEach((word, wi) => {
      if (wi > 0) {
        const prev = pieces[pieces.length - 1];
        const joins = prev?.hl && word[0]?.hl;
        if (joins) runs[runs.length - 1]!.x1 += space;
        cx += space;
      }
      for (const part of word) {
        const w = ctx.measureText(part.text).width;
        pieces.push({ text: part.text, hl: part.hl, x: cx, w });
        if (part.hl) {
          const last = runs[runs.length - 1];
          if (last && Math.abs(last.x1 - cx) < 0.5) last.x1 = cx + w;
          else runs.push({ x0: cx, x1: cx + w });
        }
        cx += w;
      }
    });
    if (p.hl.kind === "marker") {
      ctx.fillStyle = p.hl.color;
      for (const r of runs) {
        ctx.beginPath();
        ctx.roundRect(r.x0 - size * 0.06, baseline - size * 0.8, r.x1 - r.x0 + size * 0.12, size * 1.02, size * 0.12);
        ctx.fill();
      }
    }
    if (p.hl.kind === "underline") {
      ctx.fillStyle = p.hl.color;
      for (const r of runs) ctx.fillRect(r.x0, baseline + size * 0.1, r.x1 - r.x0, Math.max(2, size * 0.07));
    }
    for (const piece of pieces) {
      ctx.fillStyle = piece.hl && p.hl.kind === "text" ? p.hl.color : p.color;
      ctx.fillText(piece.text, piece.x, baseline);
    }
  });
}

/** Five-pointed stars, filled for the rating and faint for the rest. */
function drawStars(ctx: Ctx, rating: number, x: number, top: number, size: number, color: string): number {
  const r = Math.max(0, Math.min(5, Math.round(rating)));
  const gap = size * 0.22;
  for (let i = 0; i < 5; i++) {
    const cx = x + i * (size + gap) + size / 2;
    const cy = top + size / 2 + size * 0.04;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const rad = k % 2 === 0 ? size / 2 : size * 0.21;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      ctx.lineTo(cx + rad * Math.cos(a), cy + rad * Math.sin(a));
    }
    ctx.closePath();
    ctx.globalAlpha = i < r ? 1 : 0.22;
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return 5 * size + 4 * gap;
}

/** Cuts a single line of text to fit, with an ellipsis. */
function ellipsize(ctx: Ctx, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

interface AuthorStyle {
  avatarBg: string;
  avatarInk: string;
  avatarRing?: string;
  name: string;
  meta: string;
}

/** Photo or initials, then name and role · company, vertically centred on `cy`. Returns the width used. */
function drawAuthor(ctx: Ctx, t: CardTestimonial, photo: HTMLImageElement | null, x: number, cy: number, base: number, maxWidth: number, s: AuthorStyle): number {
  const d = base * 2.4;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + d / 2, cy, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = s.avatarBg;
  ctx.fill();
  if (photo) {
    ctx.clip();
    const scale = Math.max(d / photo.naturalWidth, d / photo.naturalHeight);
    const w = photo.naturalWidth * scale;
    const h = photo.naturalHeight * scale;
    ctx.drawImage(photo, x + (d - w) / 2, cy - h / 2, w, h);
  } else {
    ctx.fillStyle = s.avatarInk;
    ctx.font = font(700, d * 0.36, SANS);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(t.authorName), x + d / 2, cy + d * 0.02);
  }
  ctx.restore();
  if (s.avatarRing) {
    ctx.beginPath();
    ctx.arc(x + d / 2, cy, d / 2 - 1, 0, Math.PI * 2);
    ctx.strokeStyle = s.avatarRing;
    ctx.lineWidth = Math.max(2, base * 0.07);
    ctx.stroke();
  }

  const tx = x + d + base * 0.6;
  const room = Math.max(40, maxWidth - (tx - x));
  const meta = [t.authorRole, t.authorCompany].filter(Boolean).join(" · ");
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = font(700, base, SANS);
  ctx.fillStyle = s.name;
  const name = ellipsize(ctx, t.authorName, room);
  ctx.fillText(name, tx, meta ? cy - base * 0.12 : cy + base * 0.36);
  let used = ctx.measureText(name).width;
  if (meta) {
    ctx.font = font(400, base * 0.85, SANS);
    ctx.fillStyle = s.meta;
    const m = ellipsize(ctx, meta, room);
    ctx.fillText(m, tx, cy + base * 0.95);
    used = Math.max(used, ctx.measureText(m).width);
  }
  return tx - x + used;
}

/** The project's name, with "Made with Laurels" under it. Aligned on `x` (right edge or centre). */
function drawCredit(ctx: Ctx, o: CardOptions, x: number, cy: number, base: number, color: string, align: "right" | "center") {
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.font = font(700, base * 0.9, SANS);
  ctx.fillText(ellipsize(ctx, o.projectName, base * 14), x, o.badge ? cy - base * 0.08 : cy + base * 0.32);
  if (o.badge) {
    ctx.globalAlpha = 0.62;
    ctx.font = font(500, base * 0.62, SANS);
    ctx.fillText("Made with Laurels", x, cy + base * 0.72);
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = "left";
}

/** Width the credit takes, to keep the author's name clear of it. */
function creditWidth(ctx: Ctx, o: CardOptions, base: number): number {
  ctx.font = font(700, base * 0.9, SANS);
  const name = Math.min(ctx.measureText(o.projectName).width, base * 14);
  ctx.font = font(500, base * 0.62, SANS);
  return Math.max(name, o.badge ? ctx.measureText("Made with Laurels").width : 0);
}

function drawReward(ctx: Ctx, x: number, top: number, base: number, color: string) {
  const size = base * 0.8;
  ctx.beginPath();
  ctx.arc(x + size * 0.25, top + size * 0.62, size * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = BRAND.coral;
  ctx.fill();
  ctx.font = font(500, size, SANS);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(REWARD_LABEL, x + size * 0.85, top + size * 0.95);
  ctx.globalAlpha = 1;
}

/** Things stacked in a column: each has a height and draws itself at a top edge. */
interface Block {
  h: number;
  draw: (top: number) => void;
}

/** Stacks blocks with gaps, centred between `top` and `bottom`. */
function drawColumn(blocks: (Block | null)[], gap: number, top: number, bottom: number) {
  const list = blocks.filter((b): b is Block => !!b);
  const total = list.reduce((sum, b) => sum + b.h, 0) + gap * (list.length - 1);
  let y = top + Math.max(0, (bottom - top - total) / 2);
  for (const b of list) {
    b.draw(y);
    y += b.h + gap;
  }
}

interface Design {
  (ctx: Ctx, t: CardTestimonial, photo: HTMLImageElement | null, spec: SizedSpec, o: CardOptions): void;
}

/**
 * Shared frame for the designs with the quote on top and the author at the bottom:
 * fills the background, draws the footer, and gives back the space left for the quote.
 */
function frame(
  ctx: Ctx,
  t: CardTestimonial,
  photo: HTMLImageElement | null,
  spec: Spec,
  o: CardOptions,
  look: { bg: string; left: number; credit: string; author: AuthorStyle },
) {
  const { W, H, padX, padBottom, base } = spec;
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, W, H);
  const footerH = base * 2.4;
  const cy = H - padBottom - footerH / 2;
  const credit = creditWidth(ctx, o, base);
  drawAuthor(ctx, t, photo, look.left, cy, base, W - padX - look.left - credit - base * 1.5, look.author);
  drawCredit(ctx, o, W - padX, cy, base, look.credit, "right");
  return { top: spec.padTop, bottom: H - padBottom - footerH - base * 1.4, left: look.left, width: W - padX - look.left };
}

const starsBlock = (ctx: Ctx, t: CardTestimonial, x: number, base: number, color: string): Block | null =>
  t.rating ? { h: base * 1.05, draw: (top) => drawStars(ctx, t.rating!, x, top, base * 1.05, color) } : null;

const rewardBlock = (ctx: Ctx, t: CardTestimonial, x: number, base: number, color: string): Block | null =>
  t.rewarded ? { h: base * 0.9, draw: (top) => drawReward(ctx, x, top, base, color) } : null;

/** Height left for the main text once the other blocks and gaps are taken out. */
const roomFor = (area: { top: number; bottom: number }, gap: number, others: (Block | null)[]) => {
  const list = others.filter(Boolean) as Block[];
  return area.bottom - area.top - list.reduce((s, b) => s + b.h, 0) - gap * list.length;
};

const words = (t: CardTestimonial) => markWords(t.text, t.highlights ?? []);

/** A · Ivory, the serif quote from the walls, a stripe of the accent colour. */
const paper: Design = (ctx, t, photo, spec, o) => {
  const { base, padX } = spec;
  const stripe = Math.round(base * 0.55);
  const area = frame(ctx, t, photo, spec, o, {
    bg: BRAND.ivory,
    left: padX + stripe,
    credit: BRAND.ink,
    author: { avatarBg: o.accent, avatarInk: readableOn(o.accent), name: BRAND.ink, meta: BRAND.muted },
  });
  ctx.fillStyle = o.accent;
  ctx.fillRect(0, 0, stripe, spec.H);
  const gap = base * 0.8;
  const stars = starsBlock(ctx, t, area.left, base, BRAND.star);
  const reward = rewardBlock(ctx, t, area.left, base, BRAND.ink);
  const quote = fitParagraph(ctx, quoted(words(t)), { width: area.width, height: roomFor(area, gap, [stars, reward]) }, {
    family: SERIF, weight: 400, italic: true, lineHeight: 1.14, color: BRAND.ink, hl: { kind: "marker", color: BRAND.coralSoft }, min: base * 1.1, max: base * 2.3,
  });
  drawColumn([stars, { h: heightOf(quote), draw: (top) => drawParagraph(ctx, quote, area.left, top) }, reward], gap, area.top, area.bottom);
};

/** B · The accent colour edge to edge, heavy type, highlights in coral. */
const bold: Design = (ctx, t, photo, spec, o) => {
  const { base, padX } = spec;
  const fg = readableOn(o.accent);
  // Coral on the accent when it reads; otherwise highlights are underlined.
  const coralReads = contrastRatio(BRAND.coral, o.accent) >= 3;
  const area = frame(ctx, t, photo, spec, o, {
    bg: o.accent,
    left: padX,
    credit: fg,
    author: { avatarBg: coralReads ? BRAND.coral : fg, avatarInk: coralReads ? BRAND.ink : o.accent, name: fg, meta: fg },
  });
  const gap = base * 0.8;
  const stars = starsBlock(ctx, t, area.left, base, coralReads ? BRAND.coral : fg);
  const reward = rewardBlock(ctx, t, area.left, base, fg);
  const quote = fitParagraph(ctx, words(t), { width: area.width, height: roomFor(area, gap, [stars, reward]) }, {
    family: DISPLAY, weight: 700, lineHeight: 1.1, color: fg, hl: coralReads ? { kind: "text", color: BRAND.coral } : { kind: "underline", color: fg }, min: base * 1.05, max: base * 2.2,
  });
  drawColumn([stars, { h: heightOf(quote), draw: (top) => drawParagraph(ctx, quote, area.left, top) }, reward], gap, area.top, area.bottom);
};

/** C · The highlighted words (or first sentence) huge, with the full testimonial under them. */
const pull: Design = (ctx, t, photo, spec, o) => {
  const { base, padX } = spec;
  const ring = contrastRatio(o.accent, BRAND.ivory) >= 3 ? o.accent : BRAND.ink;
  const area = frame(ctx, t, photo, spec, o, {
    bg: BRAND.paper,
    left: padX,
    credit: BRAND.ink,
    author: { avatarBg: BRAND.ivory, avatarInk: ring, avatarRing: BRAND.line, name: BRAND.ink, meta: BRAND.muted },
  });
  const gap = base * 0.8;
  const stars = starsBlock(ctx, t, area.left, base, BRAND.star);
  const reward = rewardBlock(ctx, t, area.left, base, BRAND.ink);
  const room = roomFor(area, gap, [stars, reward]);
  const { phrase, whole } = pullQuote(t.text, t.highlights ?? []);
  const bigWords = quoted(markWords(phrase).map((w) => w.map((p) => ({ ...p, hl: true }))));
  const big = fitParagraph(ctx, bigWords, { width: area.width, height: whole ? room : room * 0.58 }, {
    family: DISPLAY, weight: 800, lineHeight: 1.04, color: BRAND.ink, hl: { kind: "marker", color: BRAND.coral }, min: base * 1.4, max: base * 3.7,
  });
  const full = whole
    ? null
    : fitParagraph(ctx, markWords(t.text), { width: area.width, height: room - heightOf(big) - gap }, {
        family: SANS, weight: 400, lineHeight: 1.4, color: BRAND.body, hl: { kind: "marker", color: "transparent" }, min: base * 0.72, max: base * 1.15,
      });
  drawColumn(
    [
      stars,
      { h: heightOf(big), draw: (top) => drawParagraph(ctx, big, area.left, top) },
      full && { h: heightOf(full), draw: (top) => drawParagraph(ctx, full, area.left, top) },
      reward,
    ],
    gap,
    area.top,
    area.bottom,
  );
};

/** D · A white card on the accent colour, like a post. */
const framed: Design = (ctx, t, photo, spec, o) => {
  const { W, H, base } = spec;
  const fg = readableOn(o.accent);
  ctx.fillStyle = o.accent;
  ctx.fillRect(0, 0, W, H);

  const cardW = W - (spec.size === "landscape" ? 160 : 140);
  const pad = base * 2;
  const innerW = cardW - pad * 2;
  const headH = base * 2.4;
  const gap = base * 0.9;
  const creditH = o.badge ? base * 1.7 : base * 1.1;
  const marginY = base * 1.8;
  const rewardH = t.rewarded ? base * 0.9 + gap : 0;
  const maxQuote = H - marginY * 2 - pad * 2 - headH - gap - rewardH - creditH - base * 1.2;
  const quote = fitParagraph(ctx, words(t), { width: innerW, height: maxQuote }, {
    family: SANS, weight: 500, lineHeight: 1.38, color: BRAND.body, hl: { kind: "marker", color: BRAND.coralSoft }, min: base * 0.85, max: base * 1.55,
  });
  const cardH = pad * 2 + headH + gap + heightOf(quote) + rewardH;
  const total = cardH + base * 1.2 + creditH;
  const x = (W - cardW) / 2;
  const y = (H - total) / 2;

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = base * 1.6;
  ctx.shadowOffsetY = base * 0.5;
  ctx.fillStyle = BRAND.paper;
  ctx.beginPath();
  ctx.roundRect(x, y, cardW, cardH, base * 1.1);
  ctx.fill();
  ctx.restore();

  const starW = t.rating ? 5 * base * 0.9 + 4 * base * 0.9 * 0.22 : 0;
  drawAuthor(ctx, t, photo, x + pad, y + pad + headH / 2, base, innerW - starW - base, {
    avatarBg: o.accent, avatarInk: fg, name: BRAND.ink, meta: BRAND.muted,
  });
  if (t.rating) drawStars(ctx, t.rating, x + pad + innerW - starW, y + pad + headH / 2 - base * 0.45, base * 0.9, BRAND.star);
  drawParagraph(ctx, quote, x + pad, y + pad + headH + gap);
  if (t.rewarded) drawReward(ctx, x + pad, y + pad + headH + gap + heightOf(quote) + gap, base, BRAND.ink);
  drawCredit(ctx, o, W / 2, y + cardH + base * 1.2 + creditH / 2, base, fg, "center");
};

/** E · White, a big coral quote mark, plain strong type. */
const mark: Design = (ctx, t, photo, spec, o) => {
  const { base, padX } = spec;
  const area = frame(ctx, t, photo, spec, o, {
    bg: "#ffffff",
    left: padX,
    credit: BRAND.ink,
    author: { avatarBg: BRAND.coralSoft, avatarInk: BRAND.coralInk, name: BRAND.ink, meta: BRAND.muted },
  });
  const gap = base * 0.8;
  const markSize = base * (spec.size === "landscape" ? 7 : 8.5);
  const markBlock: Block = {
    h: markSize * 0.36,
    draw: (top) => {
      ctx.font = font(400, markSize, SERIF, true);
      ctx.fillStyle = BRAND.coral;
      ctx.textBaseline = "alphabetic";
      ctx.fillText("“", area.left - markSize * 0.04, top + markSize * 0.68);
    },
  };
  const stars = starsBlock(ctx, t, area.left, base, BRAND.star);
  const reward = rewardBlock(ctx, t, area.left, base, BRAND.ink);
  const quote = fitParagraph(ctx, words(t), { width: area.width, height: roomFor(area, gap, [markBlock, stars, reward]) }, {
    family: SANS, weight: 600, lineHeight: 1.22, color: BRAND.ink, hl: { kind: "marker", color: BRAND.coralSoft }, min: base * 0.95, max: base * 1.75,
  });
  drawColumn([markBlock, { h: heightOf(quote), draw: (top) => drawParagraph(ctx, quote, area.left, top) }, stars, reward], gap, area.top, area.bottom);
};

const DESIGNS: Record<CardDesign, Design> = { paper, bold, pull, framed, mark };

function draw(t: CardTestimonial, o: CardOptions, photo: HTMLImageElement | null): HTMLCanvasElement {
  const spec: SizedSpec = { ...SPECS[o.size], size: o.size };
  const canvas = document.createElement("canvas");
  canvas.width = spec.W;
  canvas.height = spec.H;
  const ctx = canvas.getContext("2d")!;
  DESIGNS[o.design](ctx, t, photo, spec, o);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the image"))), "image/png"));

/** A PNG of one testimonial in the chosen design and size. */
export async function renderShareCard(t: CardTestimonial, o: CardOptions): Promise<Blob> {
  const accent = /^#[0-9a-fA-F]{6}$/.test(o.accent) ? o.accent : BRAND.navy;
  const opts = { ...o, accent };
  const [, photo] = await Promise.all([loadFonts(), loadPhoto(t.authorAvatarUrl)]);
  try {
    return await toBlob(draw(t, opts, photo));
  } catch {
    // A photo the browser won't let us export: draw initials instead.
    return toBlob(draw(t, opts, null));
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
