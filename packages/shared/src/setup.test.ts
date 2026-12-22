import { describe, expect, it } from "vitest";
import { formChanged, projectSettingsSchema } from "./schemas.ts";
import { setupProgress, setupSettingsSchema } from "./setup.ts";

const none = { formChanged: false, testimonials: 0, approved: 0, embedViews: 0 };
const fresh = setupSettingsSchema.parse({});

describe("get started guide", () => {
  it("goes step by step, and the next step is the first one not done", () => {
    expect(setupProgress(none, fresh)).toMatchObject({ doneCount: 0, next: "form", hidden: false });
    const half = setupProgress({ ...none, testimonials: 2, approved: 1 }, fresh);
    expect(half.steps).toEqual([
      { id: "form", done: false },
      { id: "collect", done: true },
      { id: "approve", done: true },
      { id: "site", done: false },
    ]);
    expect(half).toMatchObject({ doneCount: 2, next: "form" });
    expect(setupProgress({ formChanged: true, testimonials: 1, approved: 1, embedViews: 3 }, fresh)).toMatchObject({ doneCount: 4, next: null });
  });

  it("lets the form and the site be ticked by hand, nothing else", () => {
    const ticked = setupSettingsSchema.parse({ done: ["site", "form", "site"] });
    expect(ticked.done).toEqual(["site", "form"]);
    expect(setupProgress(none, ticked)).toMatchObject({ doneCount: 2, next: "collect" });
    expect(setupSettingsSchema.safeParse({ done: ["approve"] }).success).toBe(false);
  });

  it("is part of every project's settings, hidden only when someone hides it", () => {
    expect(projectSettingsSchema.parse({}).setup).toEqual({ hidden: false, done: [] });
    expect(setupProgress(none, setupSettingsSchema.parse({ hidden: true })).hidden).toBe(true);
  });

  it("knows when the form has been changed from the one every project starts with", () => {
    const s = projectSettingsSchema.parse({});
    expect(formChanged(s)).toBe(false);
    expect(formChanged(projectSettingsSchema.parse({ form: { heading: "Tell us more" } }))).toBe(true);
    expect(formChanged(projectSettingsSchema.parse({ forms: [{ id: "launch1", name: "Launch", slug: "launch" }] }))).toBe(true);
  });
});
