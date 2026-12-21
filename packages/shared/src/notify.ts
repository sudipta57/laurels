/** Only Slack and Discord incoming-webhook URLs are accepted, so the server never calls arbitrary hosts. */
export function isSlackWebhook(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && u.hostname === "hooks.slack.com" && /^\/services\/[A-Za-z0-9/_-]+$/.test(u.pathname) && !u.search;
  } catch {
    return false;
  }
}

export function isDiscordWebhook(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      ["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"].includes(u.hostname) &&
      /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(u.pathname)
    );
  } catch {
    return false;
  }
}

export interface AlertInput {
  projectName: string;
  authorName: string;
  authorRole?: string | null;
  authorCompany?: string | null;
  text: string;
  rating?: number | null;
  inboxUrl: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Slack treats &, < and > as control characters (they make links and @channel pings). */
const slackEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function byline(a: AlertInput): string {
  return [a.authorName, a.authorRole, a.authorCompany].filter(Boolean).join(", ");
}

export function slackPayload(a: AlertInput) {
  const stars = a.rating ? `${"★".repeat(a.rating)} ` : "";
  const quote = clip(slackEscape(a.text), 1500)
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
  return {
    text: `New testimonial for ${slackEscape(a.projectName)} from ${slackEscape(a.authorName)}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `🌿 *New testimonial for ${slackEscape(a.projectName)}*\n${stars}\n${quote}\n— ${slackEscape(byline(a))}`,
        },
      },
      {
        type: "actions",
        elements: [{ type: "button", text: { type: "plain_text", text: "Review in inbox" }, url: a.inboxUrl }],
      },
    ],
  };
}

export function discordPayload(a: AlertInput) {
  return {
    username: "Laurels",
    // Never let customer text ping @everyone, roles or users.
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: clip(`New testimonial for ${a.projectName}`, 250),
        description: clip(`${a.rating ? `${"★".repeat(a.rating)}\n` : ""}${a.text}`, 3500),
        url: a.inboxUrl,
        color: 0xb7791f,
        footer: { text: clip(byline(a), 200) },
      },
    ],
  };
}
