/**
 * Laurels brand tokens. One source for the public pages, the wall renderer,
 * emails and the dashboard (which mirrors them as CSS variables in styles.css).
 * Palette: Warm Ivory, Midnight Navy and Coral Orange.
 */
export const BRAND = {
  ivory: "#F3EEE8",
  paper: "#FBF9F6",
  sand: "#E9E2D8",
  line: "#E2DBD2",
  lineStrong: "#D9D0C4",
  navy: "#1D2B4F",
  navyDark: "#121C36",
  navySoft: "#DFE5F0",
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
export const DEFAULT_ACCENT = BRAND.navy;

export const FONT_STACKS = {
  sans: `Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
  display: `"Bricolage Grotesque", Inter, system-ui, sans-serif`,
  quote: `"Instrument Serif", Georgia, "Times New Roman", serif`,
} as const;

/**
 * Fonts for the embed widget, added to the host page. They get their own names so
 * they can't change how the host site's own fonts look.
 */
export function widgetFontCss(base: string): string {
  return `@font-face{font-family:"Laurels Display";font-style:normal;font-weight:200 800;font-display:swap;src:url(${base}/bricolage-grotesque.woff2) format("woff2")}
@font-face{font-family:"Laurels Serif";font-style:italic;font-weight:400;font-display:swap;src:url(${base}/instrument-serif-italic.woff2) format("woff2")}`;
}

/** @font-face rules for the self-hosted fonts under /assets/fonts. */
export function fontFaceCss(base = "/assets/fonts"): string {
  return `@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(${base}/inter.woff2) format("woff2")}
@font-face{font-family:"Bricolage Grotesque";font-style:normal;font-weight:200 800;font-display:swap;src:url(${base}/bricolage-grotesque.woff2) format("woff2")}
@font-face{font-family:"Instrument Serif";font-style:italic;font-weight:400;font-display:swap;src:url(${base}/instrument-serif-italic.woff2) format("woff2")}`;
}

/** The laurel mark as inline SVG. `bg` draws the rounded tile behind it. */
export function logoSvg(opts: { size?: number; bg?: boolean; leaf?: string; tile?: string } = {}): string {
  const size = opts.size ?? 32;
  const leaf = opts.leaf ?? (opts.bg === false ? BRAND.navy : BRAND.ivory);
  const tile = opts.bg === false ? "" : `<rect width="64" height="64" rx="16" fill="${opts.tile ?? BRAND.navy}"/>`;
  const leafAt = (cx: number, cy: number, r: number) => `<ellipse cx="${cx}" cy="${cy}" rx="7" ry="3.6" transform="rotate(${r} ${cx} ${cy})" fill="${leaf}"/>`;
  const leaves = [leafAt(18, 40, -40), leafAt(14.5, 30, -70), leafAt(17, 20, -105), leafAt(46, 40, 40), leafAt(49.5, 30, 70), leafAt(47, 20, 105)].join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${tile}<path d="M27 49C17 44 13 33 20 17M37 49c10-5 14-16 7-32" stroke="${leaf}" stroke-width="3.4" fill="none" stroke-linecap="round"/>${leaves}<circle cx="32" cy="48" r="4.2" fill="${BRAND.coral}"/></svg>`;
}

/** Favicon as a data URL (the mark on its navy tile). */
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
