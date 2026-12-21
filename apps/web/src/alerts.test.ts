import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestApp } from "./test/harness.ts";

afterEach(() => vi.unstubAllGlobals());

const SLACK = "https://hooks.slack.com/services/T000/B000/XXXX";
const DISCORD = "https://discord.com/api/webhooks/123/abc";

function captureWebhooks() {
  const calls: { url: string; body: any }[] = [];
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response("ok");
  });
  return calls;
}

describe("alerts", () => {
  it("rejects webhook URLs on other hosts", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const res = await t.req(`/api/projects/${p.id}`, {
      method: "PATCH",
      json: { settings: { alerts: { slackWebhookUrl: "https://169.254.169.254/latest" } } },
      cookie,
    });
    expect(res.status).toBe(400);
  });

  it("alerts Slack and Discord when a testimonial arrives", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const save = await t.req(`/api/projects/${p.id}`, {
      method: "PATCH",
      json: { settings: { alerts: { slackWebhookUrl: SLACK, discordWebhookUrl: DISCORD } } },
      cookie,
    });
    expect(save.status).toBe(200);

    const calls = captureWebhooks();
    const res = await t.req(`/c/${p.slug}`, { form: { authorName: "Priya", text: "Lovely tool", rating: "5", consent: "true" } });
    expect(res.status).toBe(303);
    await t.flush();

    expect(calls.map((c) => c.url).sort()).toEqual([DISCORD, SLACK]);
    expect(JSON.stringify(calls.find((c) => c.url === SLACK)!.body)).toContain("Lovely tool");
    expect(calls.find((c) => c.url === DISCORD)!.body.allowed_mentions).toEqual({ parse: [] });
  });

  it("still saves the testimonial when the webhook is down", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { alerts: { slackWebhookUrl: SLACK } } }, cookie });
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("network down");
    });
    const res = await t.req(`/c/${p.slug}`, { form: { authorName: "Ann", text: "Still works", consent: "true" } });
    expect(res.status).toBe(303);
    await t.flush();
    vi.unstubAllGlobals();
    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as unknown[];
    expect(inbox).toHaveLength(1);
  });

  it("sends a test alert and reports the result", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    expect((await t.req(`/api/projects/${p.id}/alerts/test`, { method: "POST", cookie })).status).toBe(400);
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { alerts: { discordWebhookUrl: DISCORD } } }, cookie });
    const calls = captureWebhooks();
    const res = await t.req(`/api/projects/${p.id}/alerts/test`, { method: "POST", cookie });
    expect(await res.json()).toEqual({ slack: "off", discord: "sent" });
    expect(calls).toHaveLength(1);
  });
});
