import { describe, expect, it } from "vitest";
import type { Testimonial } from "@laurels/db";
import { toInboxItem, toPublic } from "./data.ts";

const row = (over: Partial<Testimonial> = {}) =>
  ({
    id: "t1",
    projectId: "p1",
    authorName: "Kim Secret",
    authorRole: "Founder",
    authorCompany: "Hidden Co",
    authorAvatarUrl: "https://example.com/kim.png",
    authorEmail: "kim@example.com",
    text: "Quick to set up.",
    rating: 5,
    videoUrl: "https://example.com/kim.mp4",
    sourceUrl: "https://x.com/kim/status/1",
    favourite: false,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    highlights: [],
    rewarded: false,
    anonymous: true,
    ...over,
  }) as Testimonial;

describe("toPublic", () => {
  it("drops the video and the link back for anonymous testimonials", () => {
    const pub = toPublic(row());
    expect(pub.authorName).not.toBe("Kim Secret");
    expect(pub.authorCompany).toBeNull();
    expect(pub.authorAvatarUrl).toBeNull();
    expect(pub.videoUrl).toBeNull();
    expect(pub.sourceUrl).toBeNull();
    expect(pub.text).toBe("Quick to set up.");
  });

  it("keeps them when the person shared with their name", () => {
    const pub = toPublic(row({ anonymous: false }));
    expect(pub.videoUrl).toBe("https://example.com/kim.mp4");
    expect(pub.sourceUrl).toBe("https://x.com/kim/status/1");
  });

  it("still shows the team everything in the inbox", () => {
    const item = toInboxItem(row());
    expect(item.videoUrl).toBe("https://example.com/kim.mp4");
    expect(item.sourceUrl).toBe("https://x.com/kim/status/1");
    expect(item.authorName).toBe("Kim Secret");
  });
});
