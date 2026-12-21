import { describe, expect, it } from "vitest";
import { SOURCE_ICONS, sourceFor } from "./source-icons.ts";

describe("sourceFor", () => {
  it("recognises common review and social sites", () => {
    expect(sourceFor("https://twitter.com/a/status/1").key).toBe("x");
    expect(sourceFor("https://www.linkedin.com/posts/x").key).toBe("linkedin");
    expect(sourceFor("https://play.google.com/store/apps/details?id=x").key).toBe("googleplay");
    expect(sourceFor("https://www.google.co.uk/maps/place/x").key).toBe("google");
    expect(sourceFor("https://www.g2.com/products/x/reviews").key).toBe("g2");
    expect(sourceFor("https://uk.trustpilot.com/review/x").key).toBe("trustpilot");
    expect(sourceFor("https://bsky.app/profile/x")).toEqual({ key: "bluesky", name: "Bluesky", label: "View on Bluesky" });
  });

  it("uses a plain link for other sites, and doesn't trust look-alikes", () => {
    expect(sourceFor("https://www.capterra.com/p/1")).toEqual({ key: "link", name: "Capterra", label: "View on Capterra" });
    expect(sourceFor("https://blog.acme.test/post")).toEqual({ key: "link", name: null, label: "View on blog.acme.test" });
    expect(sourceFor("https://google.evil.test/x").key).toBe("link");
    expect(sourceFor("https://notx.com/x").key).toBe("link");
    expect(sourceFor("not a url").key).toBe("link");
  });

  it("has only safe path data", () => {
    for (const icon of Object.values(SOURCE_ICONS)) expect(icon.path).toMatch(/^[A-Za-z0-9.,\- ]+$/);
  });
});
