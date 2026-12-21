import { readFileSync, statSync } from "node:fs";
import { BRAND } from "@laurels/shared";
import { describe, expect, it } from "vitest";

describe("brand assets", () => {
  it("ships the self-hosted font files", () => {
    for (const f of ["inter.woff2", "bricolage-grotesque.woff2", "instrument-serif-italic.woff2", "LICENSE.txt"]) {
      expect(statSync(new URL(`../public/assets/fonts/${f}`, import.meta.url)).size).toBeGreaterThan(1000);
    }
  });
});

describe("dashboard styles", () => {
  it("use the same brand colours as the shared tokens", () => {
    const css = readFileSync(new URL("../../dashboard/src/styles.css", import.meta.url), "utf8").toUpperCase();
    for (const c of [BRAND.ivory, BRAND.navy, BRAND.navyDark, BRAND.coral, BRAND.star, BRAND.ink, BRAND.muted]) expect(css).toContain(c.toUpperCase());
  });
});

describe("landing page", () => {
  it("renders the hero, the labelled example wall and the comparison", async () => {
    const { HomePage } = await import("./views/home.tsx");
    const html = String(HomePage());
    expect(html).toContain("Show off your");
    expect(html).toContain("Example wall");
    expect(html).toContain("The honest comparison");
    expect(html).toContain("/assets/fonts/inter.woff2");
  });
});
