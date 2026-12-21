import { describe, expect, it } from "vitest";
import { parseVideoUrl, videoEmbedUrl } from "./video.ts";

describe("parseVideoUrl", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", "youtube", "dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://www.loom.com/share/0123456789abcdef0123456789abcdef", "loom", "0123456789abcdef0123456789abcdef"],
  ])("accepts %s", (url, provider, id) => {
    expect(parseVideoUrl(url)).toEqual({ provider, id });
  });

  it.each([
    "javascript:alert(1)",
    "https://evil.example/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=<script>",
    "not a url",
    "",
  ])("rejects %s", (url) => {
    expect(parseVideoUrl(url)).toBeNull();
  });

  it("builds privacy-friendly embed URLs", () => {
    expect(videoEmbedUrl({ provider: "youtube", id: "abc123XYZ" })).toBe("https://www.youtube-nocookie.com/embed/abc123XYZ");
    expect(videoEmbedUrl({ provider: "loom", id: "abc123" })).toBe("https://www.loom.com/embed/abc123");
  });
});
