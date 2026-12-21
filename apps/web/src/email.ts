import { AwsClient } from "aws4fetch";
import { escapeHtml } from "@laurels/shared";

export interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

export type SendResult = { ok: true } | { ok: false; error: string };

export interface EmailSender {
  send(msg: EmailMessage): Promise<SendResult>;
}

async function errorText(res: Response): Promise<string> {
  const body = await res.text().catch(() => "");
  return `${res.status}${body ? `: ${body.slice(0, 200)}` : ""}`;
}

export function resendSender(apiKey: string): EmailSender {
  return {
    async send(msg) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: msg.from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers }),
          signal: AbortSignal.timeout(10_000),
        });
        return res.ok ? { ok: true } : { ok: false, error: `Resend ${await errorText(res)}` };
      } catch (err) {
        return { ok: false, error: `Resend: ${(err as Error).message}` };
      }
    },
  };
}

export function sesSender(cfg: { region: string; accessKeyId: string; secretAccessKey: string }): EmailSender {
  const client = new AwsClient({ accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, service: "ses", region: cfg.region });
  return {
    async send(msg) {
      try {
        const res = await client.fetch(`https://email.${cfg.region}.amazonaws.com/v2/email/outbound-emails`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            FromEmailAddress: msg.from,
            Destination: { ToAddresses: [msg.to] },
            Content: {
              Simple: {
                Subject: { Data: msg.subject, Charset: "UTF-8" },
                Body: { Html: { Data: msg.html, Charset: "UTF-8" }, Text: { Data: msg.text, Charset: "UTF-8" } },
                Headers: Object.entries(msg.headers ?? {}).map(([Name, Value]) => ({ Name, Value })),
              },
            },
          }),
        });
        return res.ok ? { ok: true } : { ok: false, error: `SES ${await errorText(res)}` };
      } catch (err) {
        return { ok: false, error: `SES: ${(err as Error).message}` };
      }
    },
  };
}

/** Development: prints emails instead of sending them. */
export function logSender(): EmailSender {
  return {
    async send(msg) {
      console.log(`[laurels] email (not sent: EMAIL_PROVIDER=log)\n  to: ${msg.to}\n  from: ${msg.from}\n  subject: ${msg.subject}\n${msg.text.replace(/^/gm, "  | ")}`);
      return { ok: true };
    },
  };
}

/** "Name <address>", with characters that could break the header removed. */
export function formatFrom(name: string, address: string): string {
  const clean = name.replace(/[\r\n"<>]/g, "").trim();
  return clean ? `"${clean}" <${address}>` : address;
}

export function testimonialRequestEmail(opts: {
  projectName: string;
  firstName: string | null;
  subject: string;
  message: string;
  link: string;
  unsubscribeUrl: string;
  reminder: boolean;
}) {
  const hi = opts.firstName ? `Hi ${opts.firstName},` : "Hi,";
  const subject = opts.reminder ? `Reminder: ${opts.subject}` : opts.subject;
  const intro = opts.reminder ? "Just a gentle nudge in case my last note got buried." : "";
  const text = [hi, "", ...(intro ? [intro, ""] : []), opts.message, "", `Share a few words: ${opts.link}`, "", `— ${opts.projectName}`, "", `Don't want these emails? ${opts.unsubscribeUrl}`].join("\n");
  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e6e3dc;border-radius:14px;padding:28px">
${p(hi)}${intro ? p(intro) : ""}${p(opts.message)}
<p style="margin:24px 0"><a href="${escapeHtml(opts.link)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">Share a few words</a></p>
<p style="margin:0;color:#656d76">— ${escapeHtml(opts.projectName)}</p>
</div>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#656d76;text-align:center">You got this because you bought from ${escapeHtml(opts.projectName)}. <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#656d76">Unsubscribe</a></p>
</body></html>`;
  return { subject, html, text };
}

/** Sent to someone right after they leave a testimonial (when the form asks for it). */
export function confirmationEmail(opts: { projectName: string; firstName: string | null; message: string; wallUrl: string; unsubscribeUrl: string }) {
  const hi = opts.firstName ? `Hi ${opts.firstName},` : "Hi,";
  const subject = `Thank you from ${opts.projectName}`;
  const body = "We got your testimonial. Once it's approved it goes on our wall, where other people can read it.";
  const text = [hi, "", opts.message, "", body, "", `See the wall: ${opts.wallUrl}`, "", `— ${opts.projectName}`, "", `Don't want emails from us? ${opts.unsubscribeUrl}`].join("\n");
  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
${p(hi)}${p(opts.message)}${p(body)}
<p style="margin:24px 0"><a href="${escapeHtml(opts.wallUrl)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">See the wall</a></p>
<p style="margin:0;color:#545B58">— ${escapeHtml(opts.projectName)}</p>
</div>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#545B58;text-align:center">You got this because you left a testimonial for ${escapeHtml(opts.projectName)}. <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#545B58">Unsubscribe</a></p>
</body></html>`;
  return { subject, html, text };
}
