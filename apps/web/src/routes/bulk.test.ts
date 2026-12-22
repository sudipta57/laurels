import { describe, expect, it } from "vitest";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";

type Item = { id: string; authorName: string; status: string; favourite: boolean; tags: string[]; kind: string };

/** A project with three imported testimonials, one form answer and one private feedback. */
async function setup() {
  const hooks: { type: string; name: string }[] = [];
  const webhookFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const json = JSON.parse(String(init?.body));
    hooks.push({ type: json.type, name: json.testimonial.authorName });
    return new Response("ok");
  }) as typeof fetch;
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp({ EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>" }, { webhookFetch, email: { instance: sender, byo: () => sender } });
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  await t.req(`/api/projects/${p.id}/import/rows`, {
    cookie,
    json: {
      status: "pending",
      rows: [
        { authorName: "Ana", text: "Five stars, easy setup", rating: "5", tags: "pricing" },
        { authorName: "Ben", text: "Good support", rating: "4", videoUrl: "https://youtu.be/abc" },
        { authorName: "Cy", text: "Too slow for us", rating: "2" },
      ],
    },
  });
  await t.req(`/c/${p.slug}`, { form: { authorName: "Dee", authorEmail: "dee@example.test", text: "Love the wall", consent: "true" } });
  await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "1", feedback: "Broken export" } });
  const list = async (query = "", who = cookie) => (await (await t.req(`/api/projects/${p.id}/testimonials${query}`, { cookie: who })).json()) as Item[];
  const names = async (query = "") => (await list(query)).map((x) => x.authorName).sort();
  const all = await list();
  const id = (name: string) => all.find((x) => x.authorName === name)!.id;
  const bulk = (json: unknown, who = cookie) => t.req(`/api/projects/${p.id}/testimonials/bulk`, { json, cookie: who });
  return { t, p, cookie, list, names, id, bulk, hooks, sent };
}

describe("inbox filters", () => {
  it("narrow the list by stars, source, tag, form, type and words", async () => {
    const { names } = await setup();
    expect(await names("?rating=5")).toEqual(["Ana"]);
    expect(await names("?rating=4up")).toEqual(["Ana", "Ben"]);
    expect(await names("?rating=low")).toEqual(["Anonymous", "Cy"]);
    expect(await names("?rating=none")).toEqual(["Dee"]);
    expect(await names("?source=csv")).toEqual(["Ana", "Ben", "Cy"]);
    expect(await names("?tag=Pricing")).toEqual(["Ana"]);
    expect(await names("?form=main")).toEqual(["Anonymous", "Dee"]);
    expect(await names("?form=main&kind=testimonial")).toEqual(["Dee"]);
    expect(await names("?media=video")).toEqual(["Ben"]);
    expect(await names("?q=SUPPORT")).toEqual(["Ben"]);
    expect(await names("?q=dee@example")).toEqual(["Dee"]);
    expect(await names("?status=pending&rating=3up&media=text")).toEqual(["Ana"]);
    expect(await names("?rating=")).toHaveLength(5);
  });

  it("refuse values they don't know", async () => {
    const { t, p, cookie } = await setup();
    const res = await t.req(`/api/projects/${p.id}/testimonials?rating=7`, { cookie });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain("rating");
  });
});

describe("bulk actions", () => {
  it("approve several at once, once each, and tell webhooks about each", async () => {
    const { t, p, cookie, id, bulk, names, hooks } = await setup();
    await t.req(`/api/projects/${p.id}/webhooks`, { json: { url: "https://hooks.example.com/x", events: ["testimonial.approved"] }, cookie });
    const res = await bulk({ action: "approve", ids: [id("Ana"), id("Ben"), id("Ben")] });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { changed: number; skipped: number; items: Item[] };
    expect(body.changed).toBe(2);
    expect(body.items.map((x) => x.status)).toEqual(["approved", "approved"]);
    expect(await names("?status=approved")).toEqual(["Ana", "Ben"]);
    // Already approved: nothing changes, and no second event.
    expect(((await (await bulk({ action: "approve", ids: [id("Ana")] })).json()) as { changed: number }).changed).toBe(0);
    await t.flush();
    expect(hooks.map((h) => `${h.type} ${h.name}`).sort()).toEqual(["testimonial.approved Ana", "testimonial.approved Ben"]);
  });

  it("hide, move back to new, and favourite", async () => {
    const { id, bulk, list } = await setup();
    await bulk({ action: "hide", ids: [id("Ana"), id("Cy")] });
    await bulk({ action: "pending", ids: [id("Cy")] });
    await bulk({ action: "favourite", ids: [id("Ana"), id("Ben")] });
    await bulk({ action: "unfavourite", ids: [id("Ben")] });
    const byName = Object.fromEntries((await list()).map((x) => [x.authorName, x]));
    expect([byName.Ana!.status, byName.Cy!.status, byName.Ben!.status]).toEqual(["hidden", "pending", "pending"]);
    expect([byName.Ana!.favourite, byName.Ben!.favourite]).toEqual([true, false]);
  });

  it("leave private feedback out of approving and hiding, but tag and delete it", async () => {
    const { id, bulk, list } = await setup();
    const feedback = id("Anonymous");
    const approve = (await (await bulk({ action: "approve", ids: [feedback, id("Dee")] })).json()) as { changed: number; skipped: number };
    expect(approve).toMatchObject({ changed: 1, skipped: 1 });
    expect((await list()).find((x) => x.id === feedback)!.status).toBe("pending");
    expect(((await (await bulk({ action: "addTag", tag: "bug", ids: [feedback] })).json()) as { changed: number }).changed).toBe(1);
    expect(((await (await bulk({ action: "delete", ids: [feedback] })).json()) as { changed: number }).changed).toBe(1);
    expect((await list()).some((x) => x.id === feedback)).toBe(false);
  });

  it("add and remove a tag, ignoring case, keeping ten at most", async () => {
    const { id, bulk, list } = await setup();
    const add = (await (await bulk({ action: "addTag", tag: "PRICING", ids: [id("Ana"), id("Ben")] })).json()) as { changed: number; skipped: number };
    expect(add).toMatchObject({ changed: 1, skipped: 1 });
    let byName = Object.fromEntries((await list()).map((x) => [x.authorName, x]));
    expect(byName.Ana!.tags).toEqual(["pricing"]);
    expect(byName.Ben!.tags).toEqual(["PRICING"]);

    const remove = (await (await bulk({ action: "removeTag", tag: "Pricing", ids: [id("Ana"), id("Ben"), id("Cy")] })).json()) as { changed: number; skipped: number };
    expect(remove).toMatchObject({ changed: 2, skipped: 1 });
    byName = Object.fromEntries((await list()).map((x) => [x.authorName, x]));
    expect(byName.Ana!.tags).toEqual([]);
    expect(byName.Ben!.tags).toEqual([]);
  });

  it("stop at ten tags", async () => {
    const { t, cookie, id, bulk, list } = await setup();
    await t.req(`/api/testimonials/${id("Cy")}`, { method: "PATCH", json: { tags: Array.from({ length: 10 }, (_, i) => `t${i}`) }, cookie });
    const res = (await (await bulk({ action: "addTag", tag: "one-more", ids: [id("Cy")] })).json()) as { changed: number; skipped: number };
    expect(res).toMatchObject({ changed: 0, skipped: 1 });
    expect((await list()).find((x) => x.authorName === "Cy")!.tags).toHaveLength(10);
  });

  it("delete several at once", async () => {
    const { id, bulk, names } = await setup();
    const res = (await (await bulk({ action: "delete", ids: [id("Ana"), id("Cy")] })).json()) as { changed: number };
    expect(res.changed).toBe(2);
    expect(await names()).toEqual(["Anonymous", "Ben", "Dee"]);
  });

  it("touch only the project's own testimonials, and only for editors", async () => {
    const { t, p, cookie, id, bulk, names } = await setup();
    // Another person's project, with the first project's ids.
    const other = await t.signUp();
    const theirs = await t.createProject(other);
    const res = await t.req(`/api/projects/${theirs.id}/testimonials/bulk`, { json: { action: "delete", ids: [id("Ana")] }, cookie: other });
    expect(((await res.json()) as { changed: number }).changed).toBe(0);
    expect(await names()).toContain("Ana");
    // Not on the team at all.
    expect((await bulk({ action: "delete", ids: [id("Ana")] }, other)).status).toBe(404);
    // A viewer sees the list but can't change it.
    const invite = await t.req(`/api/projects/${p.id}/members`, { json: { email: "view@example.test", role: "viewer" }, cookie });
    const token = ((await invite.json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    const viewer = await t.signUp("view@example.test");
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: viewer })).status).toBe(200);
    expect((await t.req(`/api/projects/${p.id}/testimonials`, { cookie: viewer })).status).toBe(200);
    expect((await bulk({ action: "approve", ids: [id("Ana")] }, viewer)).status).toBe(403);
  });

  it("reject bad requests", async () => {
    const { id, bulk } = await setup();
    expect((await bulk({ action: "addTag", ids: [id("Ana")] })).status).toBe(400);
    expect((await bulk({ action: "explode", ids: [id("Ana")] })).status).toBe(400);
    expect((await bulk({ action: "hide", ids: [] })).status).toBe(400);
    expect((await bulk({ action: "hide", ids: Array.from({ length: 51 }, (_, i) => `id-${i}`) })).status).toBe(400);
  });
});
