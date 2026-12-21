import { describe, expect, it } from "vitest";
import { makeTestApp } from "./test/harness.ts";

async function newKey(t: ReturnType<typeof makeTestApp>, cookie: string) {
  const res = await t.req("/api/keys", { json: { name: "Chrome extension" }, cookie });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; token: string; prefix: string };
}

describe("API keys", () => {
  it("creates a key that works as a Bearer token, shown only once", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const key = await newKey(t, cookie);
    expect(key.token).toMatch(/^lw_[A-Za-z0-9_-]{40,}$/);
    expect(key.token.startsWith(key.prefix)).toBe(true);

    const list = (await (await t.req("/api/keys", { cookie })).json()) as Record<string, unknown>[];
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(key.token);

    const projects = await t.req("/api/projects", { headers: { Authorization: `Bearer ${key.token}` } });
    expect(projects.status).toBe(200);
    expect(((await projects.json()) as { id: string }[])[0]!.id).toBe(p.id);
  });

  it("saves from the extension with the key", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const key = await newKey(t, cookie);
    const res = await t.req(`/api/projects/${p.id}/import/link`, {
      json: { url: "https://www.linkedin.com/posts/x", text: "Love it", authorName: "Sam", via: "extension" },
      headers: { Authorization: `Bearer ${key.token}` },
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ source: "extension" });
  });

  it("rejects bad, revoked and other users' keys", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const key = await newKey(t, cookie);
    expect((await t.req("/api/projects", { headers: { Authorization: "Bearer lw_notarealkeynotarealkeynotareal" } })).status).toBe(401);
    expect((await t.req("/api/projects", { headers: { Authorization: "Basic abc" } })).status).toBe(401);

    const other = await t.signUp();
    expect((await t.req(`/api/keys/${key.id}`, { method: "DELETE", cookie: other })).status).toBe(204);
    expect((await t.req("/api/projects", { headers: { Authorization: `Bearer ${key.token}` } })).status).toBe(200);

    expect((await t.req(`/api/keys/${key.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect((await t.req("/api/projects", { headers: { Authorization: `Bearer ${key.token}` } })).status).toBe(401);
  });

  it("can't manage keys with a key", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const key = await newKey(t, cookie);
    const auth = { Authorization: `Bearer ${key.token}` };
    expect((await t.req("/api/keys", { headers: auth })).status).toBe(403);
    expect((await t.req("/api/keys", { json: { name: "x" }, headers: auth })).status).toBe(403);
    expect((await t.req(`/api/keys/${key.id}`, { method: "DELETE", headers: auth })).status).toBe(403);
  });
});
