import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

describe("projects and inbox", () => {
  it("needs sign-in", async () => {
    const t = makeTestApp();
    expect((await t.req("/api/projects")).status).toBe(401);
  });

  it("rejects a taken slug", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    await t.createProject(cookie, "acme");
    const res = await t.req("/api/projects", { json: { name: "X", slug: "acme" }, cookie });
    expect(res.status).toBe(409);
  });

  it("keeps other users out", async () => {
    const t = makeTestApp();
    const owner = await t.signUp();
    const other = await t.signUp();
    const p = await t.createProject(owner);
    expect((await t.req(`/api/projects/${p.id}`, { cookie: other })).status).toBe(404);
    expect((await t.req(`/api/projects/${p.id}/testimonials`, { cookie: other })).status).toBe(404);
    expect((await t.req(`/api/projects/${p.id}/export?format=json`, { cookie: other })).status).toBe(404);
  });

  it("collects, approves and shows on the wall without the email", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);

    const submit = await t.req(`/c/${p.slug}`, {
      form: { authorName: "Priya", authorEmail: "priya@example.test", text: "Lovely tool", rating: "5", consent: "true" },
    });
    expect(submit.status).toBe(303);

    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials?status=pending`, { cookie })).json()) as { id: string }[];
    expect(inbox).toHaveLength(1);

    let wall = (await (await t.req(`/api/public/walls/${p.slug}`)).json()) as { testimonials: unknown[] };
    expect(wall.testimonials).toHaveLength(0);

    const patch = await t.req(`/api/testimonials/${inbox[0]!.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    expect(patch.status).toBe(200);

    const res = await t.req(`/api/public/walls/${p.slug}`);
    const text = await res.text();
    wall = JSON.parse(text);
    expect(wall.testimonials).toHaveLength(1);
    expect(text).not.toContain("priya@example.test");
  });

  it("answers a repeat inbox check with 304 Not Modified until something changes", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const send = (authorName: string) => t.req(`/c/${p.slug}`, { form: { authorName, text: "Lovely tool", rating: "5", consent: "true" } });
    await send("Priya");

    const first = await t.req(`/api/projects/${p.id}/testimonials`, { cookie });
    const tag = first.headers.get("ETag");
    expect(first.status).toBe(200);
    expect(tag).toBeTruthy();
    expect(first.headers.get("Cache-Control")).toBe("private, no-cache");

    const same = await t.req(`/api/projects/${p.id}/testimonials`, { cookie, headers: { "If-None-Match": tag! } });
    expect(same.status).toBe(304);
    expect(await same.text()).toBe("");

    await send("Ben");
    const changed = await t.req(`/api/projects/${p.id}/testimonials`, { cookie, headers: { "If-None-Match": tag! } });
    expect(changed.status).toBe(200);
    expect(changed.headers.get("ETag")).not.toBe(tag);
    expect(((await changed.json()) as unknown[]).length).toBe(2);
  });

  it("blocks cross-site form posts and shows validation errors", async () => {
    const t = makeTestApp();
    const p = await t.createProject(await t.signUp());
    const evil = await t.req(`/c/${p.slug}`, { form: { authorName: "x" }, headers: { Origin: "https://evil.example" } });
    expect(evil.status).toBe(403);
    const bad = await t.req(`/c/${p.slug}`, { form: { authorName: "", text: "hi" } });
    expect(bad.status).toBe(400);
    expect(await bad.text()).toContain("Please add your name");
  });
});

describe("README image", () => {
  it("serves an SVG of approved testimonials", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: [{ authorName: "Ana", text: "Ships fast", rating: 5 }] }, cookie });
    const res = await t.req(`/w/${p.slug}/readme.svg?count=1`);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(await res.text()).toContain("Ships fast");
    expect((await t.req(`/w/nope-nope/readme.svg`)).status).toBe(404);
  });
});
