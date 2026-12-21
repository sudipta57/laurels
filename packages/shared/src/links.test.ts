import { describe, expect, it } from "vitest";
import { canonicalTweetUrl, decodeEntities, detectLinkKind, parseTweetOembed } from "./links.ts";

describe("detectLinkKind", () => {
  it.each([
    ["https://x.com/jack/status/20", "x"],
    ["https://twitter.com/jack/status/20", "x"],
    ["https://mobile.twitter.com/jack/status/20", "x"],
    ["https://www.linkedin.com/posts/someone_activity-123", "linkedin"],
    ["https://in.linkedin.com/posts/x", "linkedin"],
    ["https://www.producthunt.com/products/laurels/reviews", "producthunt"],
    ["https://example.com/review", "other"],
  ])("%s → %s", (url, kind) => expect(detectLinkKind(url)).toBe(kind));

  it("rejects non-web links", () => {
    expect(detectLinkKind("javascript:alert(1)")).toBeNull();
    expect(detectLinkKind("nope")).toBeNull();
  });
});

describe("canonicalTweetUrl", () => {
  it("normalises post links", () => {
    expect(canonicalTweetUrl("https://twitter.com/jack/status/20?s=20")).toBe("https://x.com/jack/status/20");
  });
  it("rejects profile links", () => {
    expect(canonicalTweetUrl("https://x.com/jack")).toBeNull();
  });
});

describe("parseTweetOembed", () => {
  it("extracts text, author and date", () => {
    const t = parseTweetOembed({
      author_name: "Jane Maker",
      author_url: "https://twitter.com/janemaker",
      html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">Loving <a href="https://t.co/x">@laurels</a> &amp; its wall!<br>Second line</p>&mdash; Jane Maker (@janemaker) <a href="https://twitter.com/janemaker/status/1">March 4, 2026</a></blockquote>\n',
    });
    expect(t).toEqual({
      text: "Loving @laurels & its wall!\nSecond line",
      authorName: "Jane Maker",
      authorHandle: "janemaker",
      createdAt: new Date("March 4, 2026").toISOString(),
    });
  });

  it("returns null without post text", () => {
    expect(parseTweetOembed({ html: "<div></div>" })).toBeNull();
  });
});

describe("decodeEntities", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("&lt;b&gt; &#39;hi&#39; &#x1F33F; &unknown;")).toBe("<b> 'hi' 🌿 &unknown;");
  });
});
