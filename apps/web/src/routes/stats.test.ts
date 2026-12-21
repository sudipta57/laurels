import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

const BROWSER = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" };
type Stats = {
  days: string[];
  totals: { formViews: number; responses: number; responseRate: number | null; wallViews: number; embedViews: number };
  forms: { id: string; views: number; responses: number }[];
  walls: { id: string; pageViews: number; embedViews: number }[];
};

async function setup() {
  const t = makeTestApp();
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  await t.req(`/api/projects/${p.id}`, {
    method: "PATCH",
    json: { settings: { forms: [{ id: "launch1", name: "Launch", slug: "launch" }], widgets: [{ id: "badge", name: "Badge", layout: "badge" }] } },
    cookie,
  });
  const stats = async (days = 30) => {
    await t.flush();
    return (await (await t.req(`/api/projects/${p.id}/stats?days=${days}`, { cookie })).json()) as Stats;
  };
  return { t, p, cookie, stats };
}

describe("numbers", () => {
  it("count form visits and responses per form, with a response rate", async () => {
    const { t, p, stats } = await setup();
    for (let i = 0; i < 4; i++) await t.req(`/c/${p.slug}`, { headers: BROWSER });
    await t.req(`/c/${p.slug}/launch`, { headers: BROWSER });
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Great tool", rating: "5", consent: "true" }, headers: BROWSER });
    await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "2", feedback: "Too slow" }, headers: BROWSER });
    const s = await stats();
    expect(s.totals).toMatchObject({ formViews: 5, responses: 2, responseRate: 40 });
    expect(s.forms).toEqual([
      expect.objectContaining({ id: "main", views: 4, responses: 2 }),
      expect.objectContaining({ id: "launch1", views: 1, responses: 0 }),
    ]);
    expect(s.days).toHaveLength(30);
  });

  it("count wall page views and embeds by widget, but not other API use", async () => {
    const { t, p, stats } = await setup();
    await t.req(`/w/${p.slug}`, { headers: BROWSER });
    await t.req(`/w/${p.slug}/embed`, { headers: BROWSER });
    await t.req(`/api/public/walls/${p.slug}?float=1`, { headers: BROWSER });
    await t.req(`/api/public/walls/${p.slug}?float=1&widget=badge`, { headers: BROWSER });
    await t.req(`/api/public/walls/${p.slug}`, { headers: BROWSER }); // headless use: not a view
    const s = await stats(7);
    expect(s.totals).toMatchObject({ wallViews: 1, embedViews: 3 });
    expect(s.walls).toEqual([
      { id: "wall", name: "Wall", pageViews: 1, embedViews: 2 },
      { id: "badge", name: "Badge", pageViews: 0, embedViews: 1 },
    ]);
    expect(s.days).toHaveLength(7);
  });

  it("skip bots, link previews and prefetches", async () => {
    const { t, p, stats } = await setup();
    await t.req(`/c/${p.slug}`); // no browser at all
    await t.req(`/c/${p.slug}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" } });
    await t.req(`/w/${p.slug}`, { headers: { "User-Agent": "Slackbot-LinkExpanding 1.0" } });
    await t.req(`/w/${p.slug}`, { headers: { ...BROWSER, "Sec-Purpose": "prefetch;prerender" } });
    expect((await stats()).totals).toMatchObject({ formViews: 0, wallViews: 0 });
  });

  it("are private to the owner", async () => {
    const { t, p } = await setup();
    const other = await t.signUp();
    expect((await t.req(`/api/projects/${p.id}/stats`, { cookie: other })).status).toBe(404);
  });
});
