/**
 * Laurels brand tokens. One source for the public pages, the wall renderer,
 * emails and the dashboard (which mirrors them as CSS variables in styles.css).
 * Palette: Warm Ivory, Deep Teal Green and Coral Orange.
 */
export const BRAND = {
  ivory: "#F3EEE8",
  paper: "#FBF9F6",
  sand: "#E9E2D8",
  line: "#E2DBD2",
  lineStrong: "#D9D0C4",
  teal: "#17645F",
  tealDark: "#0E3F3C",
  tealSoft: "#D6E8E5",
  coral: "#FF6845",
  /** Coral deep enough to read as a graphic on ivory and white (stars). */
  star: "#F05A36",
  coralSoft: "#FFE3DA",
  coralInk: "#8A2A12",
  ink: "#101614",
  body: "#2B3230",
  muted: "#545B58",
  danger: "#B42318",
} as const;

/** Default accent for new walls and forms. */
export const DEFAULT_ACCENT = BRAND.teal;

export const FONT_STACKS = {
  sans: `Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
  display: `"Bricolage Grotesque", Inter, system-ui, sans-serif`,
  quote: `"Instrument Serif", Georgia, "Times New Roman", serif`,
} as const;

/** @font-face rules for the self-hosted fonts under /assets/fonts. */
export function fontFaceCss(base = "/assets/fonts"): string {
  return `@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(${base}/inter.woff2) format("woff2")}
@font-face{font-family:"Bricolage Grotesque";font-style:normal;font-weight:200 800;font-display:swap;src:url(${base}/bricolage-grotesque.woff2) format("woff2")}
@font-face{font-family:"Instrument Serif";font-style:italic;font-weight:400;font-display:swap;src:url(${base}/instrument-serif-italic.woff2) format("woff2")}`;
}

/** The laurel mark as inline SVG. `bg` draws the rounded tile behind it. */
export function logoSvg(opts: { size?: number; bg?: boolean; leaf?: string; tile?: string } = {}): string {
  const size = opts.size ?? 32;
  const leaf = opts.leaf ?? (opts.bg === false ? BRAND.teal : BRAND.ivory);
  const tile = opts.bg === false ? "" : `<rect width="64" height="64" rx="16" fill="${opts.tile ?? BRAND.teal}"/>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${tile}<path d="M22 46c-6-6-7-16-2-24M42 46c6-6 7-16 2-24" stroke="${leaf}" stroke-width="2.5" fill="none" stroke-linecap="round"/><ellipse cx="17" cy="38" rx="5" ry="2.6" transform="rotate(-50 17 38)" fill="${leaf}"/><ellipse cx="16" cy="29" rx="5" ry="2.6" transform="rotate(-75 16 29)" fill="${leaf}"/><ellipse cx="20" cy="21" rx="4.5" ry="2.4" transform="rotate(-110 20 21)" fill="${leaf}"/><ellipse cx="47" cy="38" rx="5" ry="2.6" transform="rotate(50 47 38)" fill="${leaf}"/><ellipse cx="48" cy="29" rx="5" ry="2.6" transform="rotate(75 48 29)" fill="${leaf}"/><ellipse cx="44" cy="21" rx="4.5" ry="2.4" transform="rotate(110 44 21)" fill="${leaf}"/><circle cx="32" cy="44" r="3.5" fill="${BRAND.coral}"/></svg>`;
}

/** Favicon as a data URL (the mark on its teal tile). */
export function faviconDataUrl(): string {
  return `data:image/svg+xml,${encodeURIComponent(logoSvg({ size: 64 }).replace('aria-hidden="true" focusable="false"', 'xmlns="http://www.w3.org/2000/svg"'))}`;
}

/** White or ink, whichever reads better on the given #rrggbb background (WCAG contrast). */
export function readableOn(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return "#ffffff";
  const lin = (v: string) => {
    const c = parseInt(v, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(m[1]!) + 0.7152 * lin(m[2]!) + 0.0722 * lin(m[3]!);
  const onWhite = 1.05 / (L + 0.05);
  const onInk = (L + 0.05) / 0.0533;
  return onWhite >= onInk ? "#ffffff" : BRAND.ink;
}
