import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

type Settings = { wall: Record<string, unknown>; widgets: Record<string, unknown>[] };

async function setup() {
  const t = makeTestApp();
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const patch = (settings: unknown) => t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings }, cookie });
  return { t, p, cookie, patch };
}

describe("widgets", () => {
  it("are saved with the project and kept when other settings change", async () => {
    const { patch } = await setup();
    const res = await patch({ widgets: [{ id: "hero1", name: "Hero badge", layout: "badge" }] });
    expect(res.status).toBe(200);
    const after = (await (await patch({ wall: { theme: "dark" } })).json()) as { settings: Settings };
    expect(after.settings.wall.theme).toBe("dark");
    expect(after.settings.widgets).toHaveLength(1);
    expect(after.settings.widgets[0]).toMatchObject({ id: "hero1", layout: "badge", pick: "auto" });
  });

  it("reject bad widgets", async () => {
    const { patch } = await setup();
    expect((await patch({ widgets: [{ id: "a", name: "A", layout: "spiral" }] })).status).toBe(400);
    expect((await patch({ widgets: [{ id: "a", name: "A" }, { id: "a", name: "B" }] })).status).toBe(400);
  });
});
