import { describe, expect, it } from "vitest";
import { fitWords, lineText, markWords, pullQuote, quoted, truncateLines, wordText, wrapWords, type Measure } from "./cardLayout.ts";

/** Every character is half the font size wide: easy to reason about. */
const measureAt = (size: number): Measure => (text) => text.length * size * 0.5;

describe("markWords", () => {
  it("marks the highlighted characters, also inside a word", () => {
    const words = markWords("It does not cap me at 15. Love it", ["cap me at 15"]);
    expect(words.map(wordText)).toEqual(["It", "does", "not", "cap", "me", "at", "15.", "Love", "it"]);
    expect(words[3]).toEqual([{ text: "cap", hl: true }]);
    expect(words[6]).toEqual([
      { text: "15", hl: true },
      { text: ".", hl: false },
    ]);
    expect(words[7]).toEqual([{ text: "Love", hl: false }]);
  });

  it("ignores highlights that aren't in the text, and squashes spaces", () => {
    const words = markWords("  Fast   and\nclean ", ["slow"]);
    expect(words.map(wordText)).toEqual(["Fast", "and", "clean"]);
    expect(words.flat().some((p) => p.hl)).toBe(false);
  });
});

describe("quoted", () => {
  it("adds curly quotes to the first and last words without changing the input", () => {
    const words = markWords("Great tool");
    const q = quoted(words);
    expect(q.map(wordText)).toEqual(["“Great", "tool”"]);
    expect(words.map(wordText)).toEqual(["Great", "tool"]);
  });
});

describe("wrapWords", () => {
  it("fills each line up to the width", () => {
    // At size 10 a character is 5 wide: 30 fits six characters.
    const lines = wrapWords(markWords("aa bb cc dd"), 30, measureAt(10));
    expect(lines.map(lineText)).toEqual(["aa bb", "cc dd"]);
  });

  it("gives a too-long word a line to itself", () => {
    const lines = wrapWords(markWords("a enormousword b"), 30, measureAt(10));
    expect(lines.map(lineText)).toEqual(["a", "enormousword", "b"]);
  });
});

describe("truncateLines", () => {
  it("ends the last kept line with an ellipsis that fits", () => {
    const lines = wrapWords(markWords("aa bb cc dd ee ff"), 30, measureAt(10));
    // "cc dd…" is exactly 30 wide, so it fits; at 28 it doesn't and "dd" goes.
    expect(truncateLines(lines, 2, 30, measureAt(10)).map(lineText)).toEqual(["aa bb", "cc dd…"]);
    expect(truncateLines(lines, 2, 28, measureAt(10)).map(lineText)).toEqual(["aa bb", "cc…"]);
  });

  it("leaves lines alone when they already fit", () => {
    const lines = wrapWords(markWords("aa bb"), 30, measureAt(10));
    expect(truncateLines(lines, 3, 30, measureAt(10))).toBe(lines);
  });
});

describe("fitWords", () => {
  const words = markWords("one two three four five six seven eight nine ten");

  it("picks the biggest size that fits", () => {
    const fit = fitWords({ words, width: 300, height: 100, lineHeight: 1.2, min: 10, max: 60, measureAt });
    expect(fit.truncated).toBe(false);
    expect(fit.lines.length * fit.size * 1.2).toBeLessThanOrEqual(100);
    // One step bigger would not fit.
    const bigger = fit.size + 2;
    expect(wrapWords(words, 300, measureAt(bigger)).length * bigger * 1.2).toBeGreaterThan(100);
  });

  it("cuts the words off at the smallest size when nothing fits", () => {
    const fit = fitWords({ words, width: 60, height: 24, lineHeight: 1.2, min: 10, max: 20, measureAt });
    expect(fit.size).toBe(10);
    expect(fit.truncated).toBe(true);
    expect(fit.lines).toHaveLength(2);
    expect(lineText(fit.lines[1]!)).toMatch(/…$/);
  });
});

describe("pullQuote", () => {
  it("uses the first highlight that is in the text", () => {
    expect(pullQuote("We moved over and signups went up.", ["gone", "signups went up"])).toEqual({ phrase: "signups went up", whole: false });
  });

  it("falls back to the first sentence", () => {
    expect(pullQuote("Five minutes to set up. Then it just works.")).toEqual({ phrase: "Five minutes to set up.", whole: false });
  });

  it("says when the phrase is the whole testimonial", () => {
    expect(pullQuote("Five minutes to set up.")).toEqual({ phrase: "Five minutes to set up.", whole: true });
    expect(pullQuote("Love it")).toEqual({ phrase: "Love it", whole: true });
  });

  it("shortens long sentences at a word", () => {
    const { phrase, whole } = pullQuote("word ".repeat(40).trim(), [], 30);
    expect(phrase.length).toBeLessThanOrEqual(30);
    expect(phrase).toMatch(/^word( word)*…$/);
    expect(whole).toBe(false);
  });
});
