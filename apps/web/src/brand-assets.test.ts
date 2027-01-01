import { readFileSync, statSync } from "node:fs";
import { BRAND, NIGHT, contrastRatio } from "@laurels/shared";
import { describe, expect, it } from "vitest";

describe("brand assets", () => {
  it("ships the self-hosted font files", () => {
    for (const f of ["inter.woff2", "bricolage-grotesque.woff2", "instrument-serif-italic.woff2", "LICENSE.txt"]) {
      expect(statSync(new URL(`../public/assets/fonts/${f}`, import.meta.url)).size).toBeGreaterThan(1000);
    }
  });

  it("ships the 1200×630 picture for shared links", () => {
    const png = readFileSync(new URL("../public/assets/share.png", import.meta.url));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
});

describe("dashboard styles", () => {
  it("use the same brand colours as the shared tokens", () => {
    const css = readFileSync(new URL("../../dashboard/src/styles.css", import.meta.url), "utf8");
    const vars = new Map([...css.slice(0, css.indexOf("}", css.indexOf(":root"))).matchAll(/--([a-z-]+): (#[0-9A-Fa-f]{6});/g)].map((m) => [m[1]!, m[2]!.toUpperCase()]));
    const shared = Object.entries(BRAND).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v.toUpperCase()] as const);
    for (const [name, value] of shared) if (vars.has(name)) expect(`${name} ${vars.get(name)}`).toBe(`${name} ${value}`);
    for (const name of ["ivory", "paper", "line", "line-control", "navy", "coral", "star", "ink", "muted", "ok"]) expect(vars.has(name), name).toBe(true);
  });
});

describe("colours", () => {
  it("are readable where they're used", () => {
    for (const on of [BRAND.ivory, BRAND.paper, "#ffffff"]) {
      for (const text of [BRAND.ink, BRAND.body, BRAND.muted, BRAND.coralText]) expect(contrastRatio(text, on), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(BRAND.lineControl, on)).toBeGreaterThanOrEqual(3);
    }
    for (const text of [NIGHT.text, NIGHT.body, NIGHT.soft, NIGHT.muted, NIGHT.faint, NIGHT.peach, NIGHT.gold]) expect(contrastRatio(text, NIGHT.ground), text).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(BRAND.starIdle, BRAND.coralSoft)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio("#ffffff", BRAND.starTile)).toBeGreaterThanOrEqual(3);
  });
});

describe("landing page", () => {
  it("promises only what every project really gets", async () => {
    const { HomePage } = await import("./views/home.tsx");
    const html = String(HomePage());
    for (const claim of ["11 per project", "A wall and 20 widgets per project", "25 per project", "Free on your own server"]) expect(html).toContain(claim);
  });

  it("renders the hero, the labelled example wall and the comparison", async () => {
    const { HomePage } = await import("./views/home.tsx");
    const html = String(HomePage());
    expect(html).toContain("laurels.</span>");
    expect(html).toContain("Example wall");
    expect(html).toContain("Everything Senja charges for, free.");
    expect(html).toContain("/assets/fonts/inter.woff2");
    expect(html).toContain('href="/app/?signup"');
    expect(html).not.toContain("data-waitlist");
  });

  it("says yes or no in words for every tick and cross", async () => {
    const { HomePage } = await import("./views/home.tsx");
    const cells = String(HomePage()).match(/<td class="[^"]*\b(?:yes|no)">.*?<\/td>/gs) ?? [];
    expect(cells.length).toBeGreaterThan(40);
    for (const cell of cells) expect(cell).toMatch(/<span class="sr-only">(Yes|No)/);
  });

  it("swaps sign-up for the waitlist before launch", async () => {
    const { HomePage } = await import("./views/home.tsx");
    const html = String(HomePage({ waitlist: true }));
    expect(html).toContain('action="/waitlist"');
    expect(html).not.toContain("/app/");
    expect(String(HomePage({ waitlist: true, joined: "7" }))).toContain("on the list, number 7.");
    expect(String(HomePage({ waitlist: true, joined: "invalid" }))).toContain("Enter a valid email address.");
  });
});
