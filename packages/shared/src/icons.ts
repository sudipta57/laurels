/**
 * Icons from Lucide (lucide.dev, ISC licence) for pages built as strings: the public pages,
 * the collection form and the widget. The dashboard uses the same set through lucide-react.
 */
import { ArrowLeft, ArrowRight, ArrowUpRight, Bot, Check, Circle, Code, Download, Link, Mail, Puzzle, Search, Square, Star, UserRound, Video, Webhook, X } from "lucide";

type IconNode = [tag: string, attrs: Record<string, string | number | undefined>][];

const ICONS = {
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  external: ArrowUpRight,
  check: Check,
  record: Circle,
  stop: Square,
  star: Star,
  person: UserRound,
  video: Video,
  close: X,
  // The landing page's feature tiles.
  link: Link,
  mail: Mail,
  code: Code,
  bot: Bot,
  search: Search,
  webhook: Webhook,
  download: Download,
  puzzle: Puzzle,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export interface IconOptions {
  /** CSS length; the default 1em follows the text around it. */
  size?: string;
  className?: string;
  /** Filled shapes (stars, the record dot) instead of outlines. */
  filled?: boolean;
  strokeWidth?: number;
  /** Said by screen readers. Without one the icon is decoration and hidden from them. */
  label?: string;
}

/** An icon's shapes without the outer <svg>, on a 24 by 24 grid, for drawings that place icons themselves. */
export function iconShapes(name: IconName): string {
  return (ICONS[name] as IconNode)
    .map(([tag, attrs]) => `<${tag}${Object.entries(attrs).map(([k, v]) => (v === undefined ? "" : ` ${k}="${attr(String(v))}"`)).join("")}/>`)
    .join("");
}

/** An icon as SVG markup. */
export function iconSvg(name: IconName, opts: IconOptions = {}): string {
  const body = iconShapes(name);
  const size = opts.size ?? "1em";
  const a11y = opts.label ? ` role="img" aria-label="${attr(opts.label)}"` : ` aria-hidden="true"`;
  const cls = opts.className ? ` class="${attr(opts.className)}"` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${opts.filled ? "currentColor" : "none"}" ` +
    `stroke="currentColor" stroke-width="${opts.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round" focusable="false"${cls}${a11y}>${body}</svg>`
  );
}

/** An icon as a CSS `url()`, for a mask: one definition in the stylesheet however many times it shows. */
export function iconCssUrl(name: IconName, opts: Omit<IconOptions, "label" | "className" | "size"> = {}): string {
  const svg = iconSvg(name, opts).replace(` aria-hidden="true"`, "").replace(` focusable="false"`, "");
  return `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29")}")`;
}
