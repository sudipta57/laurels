import { describe, expect, it } from "vitest";
import { discordPayload, isDiscordWebhook, isSlackWebhook, slackPayload } from "./notify.ts";

describe("webhook URL checks", () => {
  it("accepts real Slack and Discord webhook URLs", () => {
    expect(isSlackWebhook("https://hooks.slack.com/services/T000/B000/XXXX")).toBe(true);
    expect(isDiscordWebhook("https://discord.com/api/webhooks/123456/abc-DEF_1")).toBe(true);
  });
  it.each([
    "http://hooks.slack.com/services/T/B/X",
    "https://hooks.slack.com.evil.example/services/T/B/X",
    "https://evil.example/services/T/B/X",
    "https://hooks.slack.com/services/T/B/X?redirect=1",
    "https://localhost/api/webhooks/1/x",
    "nope",
  ])("rejects %s", (url) => {
    expect(isSlackWebhook(url)).toBe(false);
    expect(isDiscordWebhook(url)).toBe(false);
  });
});

const input = {
  projectName: "Acme",
  authorName: "Eve <!channel>",
  authorRole: "CTO",
  authorCompany: null,
  text: "Great @everyone <https://evil.example|click>",
  rating: 4,
  inboxUrl: "https://laurels.codewithsudipta.com/app/p/1/inbox",
};

describe("payloads", () => {
  it("escapes Slack control characters", () => {
    const json = JSON.stringify(slackPayload(input));
    expect(json).not.toContain("<!channel>");
    expect(json).not.toContain("<https://evil.example");
    expect(json).toContain("&lt;!channel&gt;");
    expect(json).toContain("★★★★");
  });
  it("blocks Discord mentions", () => {
    const p = discordPayload(input);
    expect(p.allowed_mentions).toEqual({ parse: [] });
    expect(p.embeds[0]!.url).toBe(input.inboxUrl);
  });
});
