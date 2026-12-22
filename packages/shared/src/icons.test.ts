import { describe, expect, it } from "vitest";
import { iconCssUrl, iconSvg } from "./icons.ts";

describe("icons", () => {
  it("draws a Lucide icon as decoration, hidden from screen readers", () => {
    const svg = iconSvg("external");
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('<path d="M7 7h10v10"/>');
    expect(svg).toContain('fill="none"');
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("can be filled, sized, classed and labelled", () => {
    const svg = iconSvg("star", { filled: true, size: "20px", className: "a\"b", label: "5 <stars>" });
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain('width="20px"');
    expect(svg).toContain('class="a&quot;b"');
    expect(svg).toContain('role="img" aria-label="5 &lt;stars>"');
    expect(svg).not.toContain("aria-hidden");
  });

  it("makes a CSS url that can't break out of its quotes", () => {
    const url = iconCssUrl("star", { filled: true });
    expect(url.startsWith('url("data:image/svg+xml,%3Csvg')).toBe(true);
    expect(url.slice(5, -2)).not.toMatch(/["'()\s]/);
  });
});
