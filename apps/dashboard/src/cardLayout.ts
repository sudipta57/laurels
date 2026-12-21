/**
 * Text layout for image cards, kept apart from the canvas so it can be tested:
 * which words are highlighted, how they wrap, and the biggest size that fits.
 */

/** A piece of a word, highlighted or not ("15." can be "15" highlighted and "." not). */
export interface Part {
  text: string;
  hl: boolean;
}
export type Word = Part[];
export type Line = Word[];

/** Measures text at the size being tried. */
export type Measure = (text: string) => number;

export const wordText = (w: Word) => w.map((p) => p.text).join("");
export const lineText = (l: Line) => l.map(wordText).join(" ");

/** Splits text into words, marking the characters inside highlighted phrases (each where it first appears). */
export function markWords(text: string, highlights: readonly string[] = []): Word[] {
  const clean = text.replace(/\s+/g, " ").trim();
  const marked = new Array<boolean>(clean.length).fill(false);
  for (const phrase of highlights) {
    const p = phrase.replace(/\s+/g, " ").trim();
    const at = p ? clean.indexOf(p) : -1;
    if (at >= 0) marked.fill(true, at, at + p.length);
  }
  const words: Word[] = [];
  let i = 0;
  for (const raw of clean.split(" ")) {
    if (!raw) continue;
    const word: Word = [];
    for (let j = 0; j < raw.length; j++) {
      const hl = marked[i + j]!;
      const last = word[word.length - 1];
      if (last && last.hl === hl) last.text += raw[j];
      else word.push({ text: raw[j]!, hl });
    }
    words.push(word);
    i += raw.length + 1;
  }
  return words;
}

/** Puts curly quotes around the words, as part of the first and last word so they wrap with them. */
export function quoted(words: Word[]): Word[] {
  if (!words.length) return words;
  const out = words.map((w) => w.map((p) => ({ ...p })));
  out[0]!.unshift({ text: "“", hl: false });
  out[out.length - 1]!.push({ text: "”", hl: false });
  return out;
}

/** Wraps words into lines no wider than `maxWidth`. A word wider than that gets a line to itself. */
export function wrapWords(words: Word[], maxWidth: number, measure: Measure): Line[] {
  const lines: Line[] = [];
  let line: Line = [];
  for (const w of words) {
    const next = [...line, w];
    if (line.length && measure(lineText(next)) > maxWidth) {
      lines.push(line);
      line = [w];
    } else line = next;
  }
  if (line.length) lines.push(line);
  return lines;
}

/** Cuts lines down to `max`, ending the last kept line with "…" that still fits. */
export function truncateLines(lines: Line[], max: number, maxWidth: number, measure: Measure): Line[] {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max).map((l) => l.map((w) => w.map((p) => ({ ...p }))));
  const last = kept[max - 1]!;
  const withEllipsis = () => {
    const words = last.map((w) => w.map((p) => ({ ...p })));
    const end = words[words.length - 1]!;
    const tail = end[end.length - 1]!;
    tail.text = `${tail.text.replace(/[\s,.;:!?—–-]+$/, "")}…`;
    return words;
  };
  while (last.length > 1 && measure(lineText(withEllipsis())) > maxWidth) last.pop();
  kept[max - 1] = withEllipsis();
  return kept;
}

export interface FitOptions {
  words: Word[];
  width: number;
  height: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  min: number;
  max: number;
  /** A measuring function for a given font size. */
  measureAt: (size: number) => Measure;
}

export interface Fitted {
  size: number;
  lines: Line[];
  /** Words were cut off, because even the smallest size didn't fit. */
  truncated: boolean;
}

/** The biggest font size (from `max` down to `min`) at which the words fit the box. */
export function fitWords(o: FitOptions): Fitted {
  const step = Math.max(1, Math.round(o.max / 40));
  for (let size = o.max; size >= o.min; size -= step) {
    const lines = wrapWords(o.words, o.width, o.measureAt(size));
    if (lines.length * size * o.lineHeight <= o.height) return { size, lines, truncated: false };
  }
  const measure = o.measureAt(o.min);
  const lines = wrapWords(o.words, o.width, measure);
  const fits = Math.max(1, Math.floor(o.height / (o.min * o.lineHeight)));
  return { size: o.min, lines: truncateLines(lines, fits, o.width, measure), truncated: lines.length > fits };
}

/**
 * The words for a pull quote: the first highlighted phrase, or else the first sentence,
 * shortened at a word to about `max` characters. `whole` is true when that's all of it.
 */
export function pullQuote(text: string, highlights: readonly string[] = [], max = 90): { phrase: string; whole: boolean } {
  const clean = text.replace(/\s+/g, " ").trim();
  const highlight = highlights.map((h) => h.replace(/\s+/g, " ").trim()).find((h) => h && clean.includes(h));
  let phrase = highlight ?? clean.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? clean;
  if (phrase.length > max) {
    const cut = phrase.slice(0, max - 1);
    const space = cut.lastIndexOf(" ");
    phrase = `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?—–-]+$/, "")}…`;
  }
  const bare = (s: string) => s.replace(/[\s.!?…]+$/, "");
  return { phrase, whole: bare(phrase) === bare(clean) };
}
