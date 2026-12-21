import { REWARD_LABEL, type PublicTestimonial } from "@laurels/shared";

/** Wraps text to fit `maxWidth` using the canvas's real font measurements. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1]!;
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.replace(/[\s.,;:!?]+$/, "")}…`;
    return kept;
  }
  return lines;
}

/**
 * A 1200×630 image of one testimonial, sized for X and LinkedIn posts.
 * Drawn in the browser so the server needs no fonts or image libraries.
 */
export async function renderShareCard(t: PublicTestimonial, opts: { accent: string; projectName: string; badge: boolean }): Promise<Blob> {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  ctx.fillStyle = "#faf8f4";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = opts.accent;
  ctx.fillRect(0, 0, 14, H);

  ctx.fillStyle = opts.accent;
  ctx.globalAlpha = 0.18;
  ctx.font = `bold 260px Georgia, serif`;
  ctx.fillText("“", 70, 250);
  ctx.globalAlpha = 1;

  let y = 140;
  if (t.rating) {
    ctx.font = `40px ${font}`;
    ctx.fillStyle = opts.accent;
    ctx.fillText("★".repeat(t.rating), 100, y);
    y += 30;
  }

  // Bigger text for short quotes.
  const size = t.text.length < 90 ? 52 : t.text.length < 200 ? 42 : 34;
  ctx.font = `600 ${size}px ${font}`;
  ctx.fillStyle = "#1f2328";
  const lines = wrap(ctx, t.text, W - 200, size >= 52 ? 4 : 6);
  for (const line of lines) {
    y += size * 1.3;
    ctx.fillText(line, 100, y);
  }

  ctx.font = `600 30px ${font}`;
  ctx.fillStyle = "#1f2328";
  ctx.fillText(t.authorName, 100, H - 110);
  // Testimonials given for a reward say so here too.
  const meta = [t.authorRole, t.authorCompany, t.rewarded ? REWARD_LABEL : null].filter(Boolean).join(" · ");
  if (meta) {
    ctx.font = `26px ${font}`;
    ctx.fillStyle = "#656d76";
    ctx.fillText(meta, 100, H - 72);
  }

  ctx.textAlign = "right";
  ctx.font = `600 26px ${font}`;
  ctx.fillStyle = opts.accent;
  ctx.fillText(opts.projectName, W - 70, H - 110);
  if (opts.badge) {
    ctx.font = `20px ${font}`;
    ctx.fillStyle = "#8b949e";
    ctx.fillText("Made with Laurels · laurels.dev", W - 70, H - 72);
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the image"))), "image/png"));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
