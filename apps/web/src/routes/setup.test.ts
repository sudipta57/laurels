import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { project } from "@laurels/db";
import type { SetupProgress } from "@laurels/shared";
import { makeTestApp } from "../test/harness.ts";

const BROWSER = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" };

async function setup() {
  const t = makeTestApp();
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const guide = async () => {
    await t.flush();
    const res = await t.req(`/api/projects/${p.id}/setup`, { cookie });
    expect(res.status).toBe(200);
    const g = (await res.json()) as SetupProgress & { role: string };
    return { ...g, done: g.steps.filter((s) => s.done).map((s) => s.id) };
  };
  const patch = (settings: unknown) => t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings }, cookie });
  return { t, p, cookie, guide, patch };
}

describe("get started guide", () => {
  it("starts with nothing done, and ticks steps off as they happen", async () => {
    const { t, p, cookie, guide, patch } = await setup();
    expect(await guide()).toMatchObject({ done: [], doneCount: 0, next: "form", hidden: false, role: "owner" });

    // Saving the form counts, even with nothing changed.
    expect((await patch({ form: {} })).status).toBe(200);
    expect(await guide()).toMatchObject({ done: ["form"], next: "collect" });

    // Private feedback isn't a testimonial.
    await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "2", feedback: "Too slow" }, headers: BROWSER });
    expect((await guide()).done).toEqual(["form"]);

    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Great tool", rating: "5", consent: "true" }, headers: BROWSER });
    expect(await guide()).toMatchObject({ done: ["form", "collect"], next: "approve" });

    const items = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string; kind: string }[];
    const ana = items.find((i) => i.kind === "testimonial")!;
    await t.req(`/api/testimonials/${ana.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    expect(await guide()).toMatchObject({ done: ["form", "collect", "approve"], next: "site" });

    // Opening your own wall page isn't putting it on your site; a view through the embed is.
    await t.req(`/w/${p.slug}`, { headers: BROWSER });
    expect((await guide()).next).toBe("site");
    await t.req(`/api/public/walls/${p.slug}?float=1`, { headers: BROWSER });
    expect(await guide()).toMatchObject({ doneCount: 4, next: null });
  });

  it("notices a form changed before the guide existed, and counts imports", async () => {
    const { t, p, cookie, guide } = await setup();
    // Straight into the database, like a project saved by an older version.
    const row = await t.db.select().from(project).where(eq(project.id, p.id)).get();
    const settings = { ...(row!.settings as Record<string, unknown>), form: { heading: "Tell us more" } };
    await t.db.update(project).set({ settings: settings as NonNullable<typeof row>["settings"] }).where(eq(project.id, p.id)).run();
    expect((await guide()).done).toEqual(["form"]);

    const res = await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: [{ authorName: "Bo", text: "Lovely, would buy again" }] }, cookie });
    expect(res.status).toBe(200);
    // Imports come in approved.
    expect((await guide()).done).toEqual(["form", "collect", "approve"]);
  });

  it("can be ticked by hand for the form and the site, and hidden for the team", async () => {
    const { guide, patch } = await setup();
    expect((await patch({ setup: { done: ["site"] } })).status).toBe(200);
    expect((await guide()).done).toEqual(["site"]);
    // Only the form and the site can be ticked by hand.
    expect((await patch({ setup: { done: ["approve"] } })).status).toBe(400);
    // Hiding keeps what was ticked.
    expect((await patch({ setup: { hidden: true } })).status).toBe(200);
    expect(await guide()).toMatchObject({ hidden: true, done: ["site"] });
    // Saving the form again, with both hand-ticked steps done, still works.
    expect((await patch({ setup: { done: ["site", "form"] } })).status).toBe(200);
    expect((await patch({ form: {} })).status).toBe(200);
    expect(await guide()).toMatchObject({ hidden: true, done: ["form", "site"] });
    // Other saves leave the guide alone.
    expect((await patch({ wall: { theme: "dark" } })).status).toBe(200);
    expect(await guide()).toMatchObject({ hidden: true, done: ["form", "site"] });
  });

  it("is only for people on the project", async () => {
    const { t, p } = await setup();
    expect((await t.req(`/api/projects/${p.id}/setup`)).status).toBe(401);
    const stranger = await t.signUp();
    expect((await t.req(`/api/projects/${p.id}/setup`, { cookie: stranger })).status).toBe(404);
  });
});
