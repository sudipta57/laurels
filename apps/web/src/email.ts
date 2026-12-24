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
  /** sale: after a purchase (the default); asked: someone on the team asked them from the inbox. */
  why?: "sale" | "asked";
}) {
  const hi = opts.firstName ? `Hi ${opts.firstName},` : "Hi,";
  const subject = opts.reminder ? `Reminder: ${opts.subject}` : opts.subject;
  const because = opts.why === "asked" ? `${opts.projectName} asked you for a testimonial` : `you bought from ${opts.projectName}`;
  const intro = opts.reminder ? "Just a gentle nudge in case my last note got buried." : "";
  const text = [hi, "", ...(intro ? [intro, ""] : []), opts.message, "", `Share a few words: ${opts.link}`, "", `— ${opts.projectName}`, "", `Don't want these emails? ${opts.unsubscribeUrl}`].join("\n");
  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e6e3dc;border-radius:14px;padding:28px">
${p(hi)}${intro ? p(intro) : ""}${p(opts.message)}
<p style="margin:24px 0"><a href="${escapeHtml(opts.link)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">Share a few words</a></p>
<p style="margin:0;color:#656d76">— ${escapeHtml(opts.projectName)}</p>
</div>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#656d76;text-align:center">You got this because ${escapeHtml(because)}. <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#656d76">Unsubscribe</a></p>
</body></html>`;
  return { subject, html, text };
}

/** Sent to someone right after they leave a testimonial (when the form asks for it). */
/**
 * The first name for "Hi …," from whatever someone typed into a public form: one short word
 * with no link in it, so the form can't be used to send strangers a message of someone else's choosing.
 */
export function greetingName(typed: string | null | undefined): string | null {
  const first = typed?.trim().split(/\s+/)[0] ?? "";
  if (!first || first.length > 30 || /[./:@<>\\]/.test(first)) return null;
  return first;
}

export function confirmationEmail(opts: {
  projectName: string;
  firstName: string | null;
  message: string;
  wallUrl: string;
  unsubscribeUrl: string;
  /** Private feedback: only the team sees it, and it never goes on the wall. */
  isPrivate?: boolean;
  /** The form's thank-you for answering. */
  reward?: { message: string; code: string } | null;
}) {
  const hi = opts.firstName ? `Hi ${opts.firstName},` : "Hi,";
  const subject = opts.reward ? `Your thank-you from ${opts.projectName}` : `Thank you from ${opts.projectName}`;
  const message = opts.isPrivate ? "Thanks for telling us how it went." : opts.message;
  const body = opts.isPrivate
    ? "Only our team reads your feedback. It helps us get better."
    : "We got your testimonial. Once it's approved it goes on our wall, where other people can read it.";
  const reward = opts.reward;
  const text = [
    hi,
    "",
    message,
    "",
    ...(reward ? [`Your thank-you: ${reward.message}`, ...(reward.code ? [`Code: ${reward.code}`] : []), ""] : []),
    body,
    "",
    ...(opts.isPrivate ? [] : [`See the wall: ${opts.wallUrl}`, ""]),
    `— ${opts.projectName}`,
    "",
    `Don't want emails from us? ${opts.unsubscribeUrl}`,
  ].join("\n");
  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`;
  const rewardHtml = reward
    ? `<div style="margin:0 0 16px;padding:16px 18px;border-radius:14px;background:#FFE3DA">
<p style="margin:0 0 ${reward.code ? "10px" : "0"};font-weight:600">Your thank-you: ${escapeHtml(reward.message)}</p>
${reward.code ? `<p style="margin:0;font:600 20px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.04em;padding:10px 14px;border:2px dashed #D9D0C4;border-radius:12px;background:#fff;text-align:center">${escapeHtml(reward.code)}</p>` : ""}
</div>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
${p(hi)}${p(message)}${rewardHtml}${p(body)}
${opts.isPrivate ? "" : `<p style="margin:24px 0"><a href="${escapeHtml(opts.wallUrl)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">See the wall</a></p>`}
<p style="margin:0;color:#545B58">— ${escapeHtml(opts.projectName)}</p>
</div>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#545B58;text-align:center">You got this because you ${opts.isPrivate ? "sent feedback to" : "left a testimonial for"} ${escapeHtml(opts.projectName)}. <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#545B58">Unsubscribe</a></p>
</body></html>`;
  return { subject, html, text };
}

/** An invitation to help with a project. No unsubscribe link: it's a one-off sent at a person's request. */
export function inviteEmail(opts: { projectName: string; inviter: string | null; role: string; link: string }) {
  const who = opts.inviter ? `${opts.inviter} invited you` : "You're invited";
  const can = { admin: "manage everything, including the team", editor: "approve testimonials and change walls and forms", viewer: "read testimonials and numbers" }[opts.role] ?? "help";
  const subject = `${who} to ${opts.projectName} on Laurels`;
  const line = `${who} to help with ${opts.projectName} on Laurels as ${opts.role === "admin" ? "an admin" : `a ${opts.role}`}: you can ${can}.`;
  const text = [line, "", `Accept: ${opts.link}`, "", "Sign in or create an account with this email address to accept. If you weren't expecting this, ignore it."].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
<p style="margin:0 0 16px">${escapeHtml(line)}</p>
<p style="margin:24px 0"><a href="${escapeHtml(opts.link)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">Accept the invitation</a></p>
<p style="margin:0;color:#545B58;font-size:14px">Sign in or create an account with this email address to accept. If you weren't expecting this, ignore it.</p>
</div>
</body></html>`;
  return { subject, html, text };
}

/** A link to choose a new password, sent when someone asks from the sign-in page. */
export function passwordResetEmail(opts: { link: string }) {
  const subject = "Reset your Laurels password";
  const line = "Someone (hopefully you) asked to reset the password for your Laurels account. The link works for one hour.";
  const after = "If you didn't ask, ignore this email: your password stays the same.";
  const text = [line, "", `Choose a new password: ${opts.link}`, "", after].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
<p style="margin:0 0 16px">${escapeHtml(line)}</p>
<p style="margin:24px 0"><a href="${escapeHtml(opts.link)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">Choose a new password</a></p>
<p style="margin:0;color:#545B58;font-size:14px">${escapeHtml(after)}</p>
</div>
</body></html>`;
  return { subject, html, text };
}

export function verifyEmailEmail(opts: { link: string }) {
  const subject = "Confirm your email for Laurels";
  const line = "Confirm this is your address to join teams you're invited to and to send Ask by email. The link works for one day.";
  const after = "If you didn't make a Laurels account, ignore this email.";
  const text = [line, "", `Confirm your email: ${opts.link}`, "", after].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
<p style="margin:0 0 16px">${escapeHtml(line)}</p>
<p style="margin:24px 0"><a href="${escapeHtml(opts.link)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">Confirm your email</a></p>
<p style="margin:0;color:#545B58;font-size:14px">${escapeHtml(after)}</p>
</div>
</body></html>`;
  return { subject, html, text };
}

/** The test from Connections: proves the sender works and says which one it is. */
export function connectionTestEmail(opts: { projectName: string; address: string; own: boolean }) {
  const subject = `Test email from ${opts.projectName} on Laurels`;
  const line = opts.own
    ? `This came through your own email sender, from ${opts.address}. Sale emails, Ask by email and team invites for ${opts.projectName} will go out the same way.`
    : `This came through the server's email sender, from ${opts.address}. Sale emails, Ask by email and team invites for ${opts.projectName} will go out the same way.`;
  const text = ["It works!", "", line].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
<p style="margin:0 0 12px;font-weight:600">It works!</p>
<p style="margin:0">${escapeHtml(line)}</p>
</div>
</body></html>`;
  return { subject, html, text };
}

/** Sent once when someone joins the waitlist on the landing page. */
export function waitlistWelcomeEmail(opts: { name: string | null; position: number; homeUrl: string }) {
  const hi = greetingName(opts.name);
  const subject = "You're on the Laurels waitlist";
  const lines = [
    `${hi ? `Hi ${hi}, thanks` : "Thanks"} for joining the Laurels waitlist. You're number ${opts.position}.`,
    "Laurels is a free, open-source way to collect testimonials and show them on your site. We're letting people in a few at a time, and we'll email you when it's your turn.",
  ];
  const after = "If you didn't sign up, ignore this email: we won't write again.";
  const text = [...lines, "", opts.homeUrl, "", after].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
${lines.map((l) => `<p style="margin:0 0 16px">${escapeHtml(l)}</p>`).join("\n")}
<p style="margin:24px 0"><a href="${escapeHtml(opts.homeUrl)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">See what's coming</a></p>
<p style="margin:0;color:#545B58;font-size:14px">${escapeHtml(after)}</p>
</div>
</body></html>`;
  return { subject, html, text };
}

/** Sent when an admin lets someone in from the waitlist. */
export function waitlistInviteEmail(opts: { name: string | null; link: string }) {
  const hi = greetingName(opts.name);
  const subject = "You're in: your Laurels account is ready to make";
  const lines = [
    `${hi ? `Hi ${hi}, it's` : "It's"} your turn. Thanks for waiting!`,
    "Make your account with this email address, confirm it, and you can start collecting testimonials right away.",
  ];
  const after = "Laurels is free and open source. Reply to this email if anything gets in your way.";
  const text = [...lines, "", `Make your account: ${opts.link}`, "", after].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F3EEE8;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#101614;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2DBD2;border-radius:20px;padding:28px">
${lines.map((l) => `<p style="margin:0 0 16px">${escapeHtml(l)}</p>`).join("\n")}
<p style="margin:24px 0"><a href="${escapeHtml(opts.link)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">Make my account</a></p>
<p style="margin:0;color:#545B58;font-size:14px">${escapeHtml(after)}</p>
</div>
</body></html>`;
  return { subject, html, text };
}
