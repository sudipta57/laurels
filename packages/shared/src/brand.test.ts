import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND, DEFAULT_ACCENT, faviconDataUrl, fontFaceCss, logoSvg } from "./brand.ts";
import { projectSettingsSchema } from "./schemas.ts";

describe("brand", () => {
  it("uses teal as the default accent for new projects", () => {
    expect(DEFAULT_ACCENT).toBe(BRAND.teal);
    const s = projectSettingsSchema.parse({});
    expect(s.wall.accent).toBe(BRAND.teal);
  });

  it("points the font faces at the self-hosted files", () => {
    const css = fontFaceCss();
    for (const f of ["inter.woff2", "bricolage-grotesque.woff2", "instrument-serif-italic.woff2"]) {
      expect(css).toContain(`/assets/fonts/${f}`);
      expect(readFileSync(new URL(`../../../apps/web/public/assets/fonts/${f}`, import.meta.url)).length).toBeGreaterThan(10_000);
    }
  });

  it("draws the logo with or without its tile", () => {
    expect(logoSvg()).toContain("<rect");
    expect(logoSvg({ bg: false })).not.toContain("<rect");
    expect(faviconDataUrl()).toMatch(/^data:image\/svg\+xml,%3Csvg/);
    expect(decodeURIComponent(faviconDataUrl())).toContain('xmlns="http://www.w3.org/2000/svg"');
  });
});
