import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestApp } from "../test/harness.ts";

afterEach(() => vi.unstubAllGlobals());

describe("link import", () => {
  it("reads X posts through oEmbed", async () => {
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("https://publish.x.com/oembed")) {
        expect(u).toContain(encodeURIComponent("https://x.com/janemaker/status/123"));
        return Response.json({
          author_name: "Jane Maker",
          author_url: "https://twitter.com/janemaker",
          html: '<blockquote><p lang="en">Best wall tool &amp; free!</p>&mdash; Jane <a href="#">March 4, 2026</a></blockquote>',
        });
      }
      return realFetch(url, init);
    });

    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const res = await t.req(`/api/projects/${p.id}/import/link`, { json: { url: "https://twitter.com/janemaker/status/123?s=20" }, cookie });
    expect(res.status).toBe(201);
    const item = (await res.json()) as Record<string, unknown>;
    expect(item).toMatchObject({
      authorName: "Jane Maker",
      authorRole: "@janemaker",
      text: "Best wall tool & free!",
      status: "approved",
      source: "link",
      sourceUrl: "https://x.com/janemaker/status/123",
    });

    const again = await t.req(`/api/projects/${p.id}/import/link`, { json: { url: "https://x.com/janemaker/status/123" }, cookie });
    expect(again.status).toBe(409);
  });

  it("asks for text on sites it can't read", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const url = "https://www.linkedin.com/posts/someone_activity-1";
    const res = await t.req(`/api/projects/${p.id}/import/link`, { json: { url }, cookie });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ needsText: true });

    const ok = await t.req(`/api/projects/${p.id}/import/link`, {
      json: { url, text: "Great product", authorName: "Sam", status: "pending" },
      cookie,
    });
    expect(ok.status).toBe(201);
    expect(await ok.json()).toMatchObject({ status: "pending", sourceUrl: url });
  });

  it("keeps the stars, date and company from a review site, and names the site when text is missing", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const url = "https://www.g2.com/products/acme/reviews/acme-review-123";
    const missing = await t.req(`/api/projects/${p.id}/import/link`, { json: { url }, cookie });
    expect(((await missing.json()) as { error: string }).error).toMatch(/We can't read G2 automatically/);

    const ok = await t.req(`/api/projects/${p.id}/import/link`, {
      json: { url, text: "Setup took minutes.", authorName: "Rita", authorCompany: "Kumo", rating: 4, date: "2026-10-02" },
      cookie,
    });
    expect(ok.status).toBe(201);
    expect(await ok.json()).toMatchObject({ rating: 4, authorCompany: "Kumo", createdAt: "2026-10-02T00:00:00.000Z" });

    const future = await t.req(`/api/projects/${p.id}/import/link`, {
      json: { url: `${url}-2`, text: "x", authorName: "Rita", date: "2099-01-01" },
      cookie,
    });
    expect(future.status).toBe(400);
  });
});

describe("row import", () => {
  it("imports, skips duplicates and reports bad rows", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const rows = [
      { authorName: "Ann", text: "Great", rating: "5", createdAt: "2025-05-01" },
      { authorName: "Ann", text: "great " },
      { authorName: "", text: "no name" },
      ...Array.from({ length: 12 }, (_, i) => ({ authorName: `User ${i}`, text: `Text ${i}` })),
    ];
    const res = await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows }, cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ imported: 13, duplicates: 1, failed: 1 });

    const second = await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: rows.slice(0, 1) }, cookie });
    expect(await second.json()).toMatchObject({ imported: 0, duplicates: 1 });

    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { createdAt: string; authorName: string }[];
    expect(inbox).toHaveLength(13);
    expect(inbox.find((x) => x.authorName === "Ann")?.createdAt).toBe(new Date("2025-05-01").toISOString());
  });
});

describe("switching from another tool", () => {
  it("brings tags over, and keeps people who didn't consent hidden", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const rows = [
      { authorName: "Ana", text: "Great tool", tags: "launch, pricing", consent: "true" },
      { authorName: "Kim", text: "Not for sharing", consent: "false" },
    ];
    const res = await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows, status: "approved" }, cookie });
    expect(await res.json()).toMatchObject({ imported: 2 });
    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { authorName: string; status: string; tags: string[] }[];
    expect(inbox.find((i) => i.authorName === "Ana")).toMatchObject({ status: "approved", tags: ["launch", "pricing"] });
    expect(inbox.find((i) => i.authorName === "Kim")).toMatchObject({ status: "hidden", tags: ["no consent"] });
  });
});
