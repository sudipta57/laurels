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

export const brandColours = [BRAND.ivory, BRAND.teal, BRAND.coral, BRAND.ink];
export const readDashboardCss = () => readFileSync(new URL("../../dashboard/src/styles.css", import.meta.url), "utf8");
