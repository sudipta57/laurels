import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SITE_BUILDERS } from "@laurels/shared";

const docs = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/embed");

describe("embed guides", () => {
  it("exist for every site builder in the dashboard, and the index links them", () => {
    const index = readFileSync(resolve(docs, "README.md"), "utf8");
    for (const b of SITE_BUILDERS) {
      expect(existsSync(resolve(docs, b.guide)), b.guide).toBe(true);
      expect(index, b.guide).toContain(`(${b.guide})`);
    }
  });
});
