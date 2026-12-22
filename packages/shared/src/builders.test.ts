import { describe, expect, it } from "vitest";
import { iframeCode, SITE_BUILDERS } from "./builders.ts";

describe("SITE_BUILDERS", () => {
  it("has unique ids and guides, and steps for each", () => {
    expect(new Set(SITE_BUILDERS.map((b) => b.id)).size).toBe(SITE_BUILDERS.length);
    expect(new Set(SITE_BUILDERS.map((b) => b.guide)).size).toBe(SITE_BUILDERS.length);
    for (const b of SITE_BUILDERS) {
      expect(b.steps.length).toBeGreaterThan(0);
      expect(b.guide).toMatch(/^[a-z-]+\.md$/);
    }
    expect(SITE_BUILDERS[0]!.id).toBe("html");
  });

  it("makes iframe code for the embed link", () => {
    expect(iframeCode("https://x.test/w/acme/embed", 500)).toBe(
      '<iframe src="https://x.test/w/acme/embed" title="Testimonials" loading="lazy" style="width:100%;height:500px;border:0"></iframe>',
    );
  });
});
