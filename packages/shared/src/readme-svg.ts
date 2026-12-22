import { DEFAULT_ACCENT } from "./brand.ts";
import { escapeHtml, REWARD_LABEL, sortForWall } from "./render.ts";
import type { PublicTestimonial } from "./schemas.ts";
import { iconShapes } from "./icons.ts";

/** The Lucide star, 15px across once scaled. */
const STAR = iconShapes("star");

/** Wraps text to lines of about `width` characters, at most `maxLines` (last one gets "…"). */
export function wrapText(text: string, width: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const w = word.length > width ? `${word.slice(0, width - 1)}…` : word;
    if (!line) line = w;
    else if (line.length + 1 + w.length <= width) line += ` ${w}`;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/[.,;:!?…]*$/, "").slice(0, width - 1)}…`;
    return kept;
  }
  return lines;
}

/**
 * A self-contained SVG for GitHub READMEs (and anywhere images work): up to `count`
 * testimonials, favourites first. Follows the viewer's light/dark setting.
 */
export function renderReadmeSvg(items: PublicTestimonial[], opts: { count: number; accent: string; badge: boolean; name: string }): string {
  const W = 800;
  const PAD = 20;
  const accent = /^#[0-9a-fA-F]{6}$/.test(opts.accent) ? opts.accent : DEFAULT_ACCENT;
  const chosen = sortForWall(items).slice(0, Math.max(1, Math.min(6, opts.count)));

  let y = PAD;
  const cards = chosen.map((t) => {
    const lines = wrapText(t.text, 88, 4);
    const top = y;
    const stars = t.rating ? 1 : 0;
    const h = 24 + stars * 22 + lines.length * 22 + 34;
    y += h + 12;
    const who = [t.authorName, t.authorRole, t.authorCompany, t.rewarded ? REWARD_LABEL : null].filter(Boolean).join(" · ");
    let ty = top + 24;
    const parts = [`<rect x="${PAD}" y="${top}" width="${W - PAD * 2}" height="${h}" rx="12" class="card"/>`];
    if (t.rating) {
      ty += 4;
      for (let i = 0; i < 5; i++) {
        const cls = i < t.rating ? "stars" : "stars off";
        parts.push(`<g class="${cls}" transform="translate(${PAD + 20 + i * 17} ${ty - 2}) scale(0.625)">${STAR}</g>`);
      }
      ty += 22;
    }
    for (const l of lines) {
      ty += 4;
      parts.push(`<text x="${PAD + 20}" y="${ty + 14}" class="text">${escapeHtml(l)}</text>`);
      ty += 18;
    }
    parts.push(`<text x="${PAD + 20}" y="${top + h - 16}" class="who">— ${escapeHtml(who)}</text>`);
    return parts.join("");
  });
  if (!chosen.length) {
    cards.push(`<text x="${W / 2}" y="${PAD + 30}" text-anchor="middle" class="who">No testimonials yet</text>`);
    y += 50;
  }
  const footer = opts.badge ? `<text x="${W - PAD}" y="${y + 8}" text-anchor="end" class="badge">Made with Laurels</text>` : "";
  const H = y + (opts.badge ? 20 : 0);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Testimonials for ${escapeHtml(opts.name)}">
<style>
text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.card{fill:#ffffff;stroke:#e6e3dc}
.text{font-size:15px;fill:#1f2328}
.who{font-size:13px;fill:#656d76;font-weight:600}
.stars{fill:${accent}}
.off{fill:#e6e3dc}
.badge{font-size:11px;fill:#8b949e}
@media (prefers-color-scheme:dark){.card{fill:#161b22;stroke:#30363d}.text{fill:#e6edf3}.who{fill:#8b949e}.off{fill:#30363d}}
</style>
${cards.join("\n")}
${footer}
</svg>`;
}
