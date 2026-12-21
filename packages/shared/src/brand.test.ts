import { describe, expect, it } from "vitest";
import { BRAND, contrastRatio, DEFAULT_ACCENT, faviconDataUrl, fontFaceCss, logoSvg, readableOn } from "./brand.ts";
import { projectSettingsSchema } from "./schemas.ts";

describe("brand", () => {
  it("uses navy as the default accent for new projects", () => {
    expect(DEFAULT_ACCENT).toBe(BRAND.navy);
    const s = projectSettingsSchema.parse({});
    expect(s.wall.accent).toBe(BRAND.navy);
  });

  it("points the font faces at the self-hosted files", () => {
    const css = fontFaceCss();
    for (const f of ["inter.woff2", "bricolage-grotesque.woff2", "instrument-serif-italic.woff2"]) {
      expect(css).toContain(`/assets/fonts/${f}`);
    }
  });

  it("draws the logo with or without its tile", () => {
    expect(logoSvg()).toContain("<rect");
    expect(logoSvg({ bg: false })).not.toContain("<rect");
    expect(faviconDataUrl()).toMatch(/^data:image\/svg\+xml,%3Csvg/);
    expect(decodeURIComponent(faviconDataUrl())).toContain('xmlns="http://www.w3.org/2000/svg"');
  });
});

describe("readableOn", () => {
  it("picks white on dark colours and ink on light ones", () => {
    expect(readableOn(BRAND.navy)).toBe("#ffffff");
    expect(readableOn("#000000")).toBe("#ffffff");
    expect(readableOn("#FFD400")).toBe(BRAND.ink);
    expect(readableOn(BRAND.coral)).toBe(BRAND.ink);
    expect(readableOn("nope")).toBe("#ffffff");
  });
});

describe("contrastRatio", () => {
  it("matches the WCAG numbers", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
    // Coral reads on navy, not on a coral-ish red.
    expect(contrastRatio(BRAND.coral, BRAND.navy)).toBeGreaterThan(4);
    expect(contrastRatio(BRAND.coral, "#E4572E")).toBeLessThan(1.5);
    expect(contrastRatio("nope", "#ffffff")).toBe(1);
  });
});
