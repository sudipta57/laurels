import { describe, expect, it } from "vitest";
import { guessAuthor, isPostUrl, normaliseBaseUrl } from "./page.ts";

describe("normaliseBaseUrl", () => {
  it("keeps only the origin", () => {
    expect(normaliseBaseUrl("https://laurels.codewithsudipta.com/app/ ")).toBe("https://laurels.codewithsudipta.com");
    expect(normaliseBaseUrl("http://localhost:3000/")).toBe("http://localhost:3000");
  });
  it("refuses plain http on the internet and non-web links", () => {
    expect(normaliseBaseUrl("http://laurels.codewithsudipta.com")).toBeNull();
    expect(normaliseBaseUrl("javascript:alert(1)")).toBeNull();
    expect(normaliseBaseUrl("laurels.codewithsudipta.com")).toBeNull();
  });
});

describe("isPostUrl", () => {
  it("spots X posts", () => {
    expect(isPostUrl("https://x.com/jack/status/20")).toBe(true);
    expect(isPostUrl("https://twitter.com/jack/status/20?s=20")).toBe(true);
    expect(isPostUrl("https://x.com/jack")).toBe(false);
    expect(isPostUrl("https://example.com/jack/status/20")).toBe(false);
  });
});

describe("guessAuthor", () => {
  it.each([
    ['Jane Maker on X: "Laurels is great" / X', "Jane Maker"],
    ['(3) Jane Maker on X: "hi" / X', "Jane Maker"],
    ["Sam Lee on LinkedIn: Loved working with…", "Sam Lee"],
    ["Some blog post", ""],
    [undefined, ""],
  ])("%s → %s", (title, name) => expect(guessAuthor(title)).toBe(name));
});
