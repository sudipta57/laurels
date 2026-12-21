import {
  discordPayload,
  isDiscordWebhook,
  isSlackWebhook,
  slackPayload,
  type AlertInput,
  type AlertSettings,
} from "@laurels/shared";

export type AlertResult = "off" | "sent" | `failed: ${string}`;

async function post(url: string, body: unknown): Promise<AlertResult> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? "sent" : `failed: ${res.status}`;
  } catch (err) {
    return `failed: ${(err as Error).name === "TimeoutError" ? "timeout" : "network error"}`;
  }
}

/** Sends a new-testimonial alert to every configured channel. Never throws. */
export async function sendAlerts(alerts: AlertSettings, input: AlertInput): Promise<{ slack: AlertResult; discord: AlertResult }> {
  const [slack, discord] = await Promise.all([
    alerts.slackWebhookUrl && isSlackWebhook(alerts.slackWebhookUrl)
      ? post(alerts.slackWebhookUrl, slackPayload(input))
      : Promise.resolve<AlertResult>("off"),
    alerts.discordWebhookUrl && isDiscordWebhook(alerts.discordWebhookUrl)
      ? post(alerts.discordWebhookUrl, discordPayload(input))
      : Promise.resolve<AlertResult>("off"),
  ]);
  return { slack, discord };
}
