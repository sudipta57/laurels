import { and, count, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { emailOptout, project, projectMember, scheduledEmail, testimonial, user, type Database, type Project } from "@laurels/db";
import { ASK_REMINDER_DAYS, type FormSettings, type ProjectSettings } from "@laurels/shared";
import type { Config } from "./config.ts";
import { emailFor } from "./connections.ts";
import { projectSettings } from "./data.ts";
import { confirmationEmail, formatFrom, greetingName, inviteEmail, logSender, resendSender, sesSender, testimonialRequestEmail, type EmailSender } from "./email.ts";
import type { SecretBox } from "./secrets.ts";
import type { Buyer } from "./stripe.ts";

const DAY = 86_400_000;

export interface EmailDeps {
  /** The server's own sender (null if not configured). */
  instance: EmailSender | null;
  /** A sender using a project's own Resend key. */
  byo: (apiKey: string) => EmailSender;
  /** A sender using a project's own Amazon SES keys (tests pass a fake). */
  byoSes?: (cfg: { region: string; accessKeyId: string; secretAccessKey: string }) => EmailSender;
}

export function emailDepsFromConfig(config: Config): EmailDeps {
  const e = config.email;
  const instance = !e ? null : e.provider === "resend" ? resendSender(e.apiKey) : e.provider === "ses" ? sesSender(e) : logSender();
  return { instance, byo: resendSender };
}

async function hasOptedOut(db: Database, projectId: string, email: string) {
  return Boolean(
    await db
      .select({ e: emailOptout.email })
      .from(emailOptout)
      .where(and(eq(emailOptout.projectId, projectId), eq(emailOptout.email, email)))
      .get(),
  );
}

async function hasTestimonialFrom(db: Database, projectId: string, email: string) {
  return Boolean(
    await db
      .select({ id: testimonial.id })
      .from(testimonial)
      .where(and(eq(testimonial.projectId, projectId), sql`lower(${testimonial.authorEmail}) = ${email}`))
      .get(),
  );
}

export type ScheduleResult = "scheduled" | "disabled" | "unsubscribed" | "already-left-one" | "recently-asked";

/** Called from the Stripe webhook: schedules the first email after the configured delay. */
export async function scheduleFromSale(db: Database, p: Project, buyer: Buyer, eventId: string, now = new Date()): Promise<ScheduleResult> {
  const s = projectSettings(p).sales;
  if (!s.enabled) return "disabled";
  if (await hasOptedOut(db, p.id, buyer.email)) return "unsubscribed";
  if (await hasTestimonialFrom(db, p.id, buyer.email)) return "already-left-one";
  // Repeat buyers (and Stripe sending two events for one purchase) are asked once every 60 days at most.
  const recent = await db
    .select({ id: scheduledEmail.id })
    .from(scheduledEmail)
    .where(and(eq(scheduledEmail.projectId, p.id), eq(scheduledEmail.toEmail, buyer.email), gte(scheduledEmail.createdAt, new Date(now.getTime() - 60 * DAY))))
    .get();
  if (recent) return "recently-asked";

  await db
    .insert(scheduledEmail)
    .values({
      id: crypto.randomUUID(),
      projectId: p.id,
      kind: "request",
      toEmail: buyer.email,
      toName: buyer.name,
      sendAt: new Date(now.getTime() + s.delayDays * DAY),
      sourceEventId: eventId,
    })
    .onConflictDoNothing()
    .run();
  return "scheduled";
}

/** Emails sent this calendar month (UTC) through the server's sender, across all of a user's projects. */
export async function instanceSentThisMonth(db: Database, ownerId: string, now = new Date()): Promise<number> {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const row = await db
    .select({ n: count() })
    .from(scheduledEmail)
    .innerJoin(project, eq(project.id, scheduledEmail.projectId))
    .where(
      and(
        eq(project.ownerId, ownerId),
        eq(scheduledEmail.status, "sent"),
        eq(scheduledEmail.viaInstance, true),
        gte(scheduledEmail.sentAt, monthStart),
      ),
    )
    .get();
  return row?.n ?? 0;
}

/** Accounts younger than this get the smaller cap below through the server's sender. */
export const NEW_ACCOUNT_DAYS = 7;
export const NEW_ACCOUNT_CAP = 10;

/**
 * How many emails a project owner may send through the server's sender this month (0: no limit).
 * A brand-new account gets a small allowance for its first week, so opening accounts
 * one after another doesn't hand out a full month of the server's email each time.
 */
export async function instanceMonthlyCap(db: Database, config: Pick<Config, "emailMonthlyCap">, ownerId: string, now = new Date()): Promise<number> {
  if (config.emailMonthlyCap <= 0) return 0;
  const owner = await db.select({ createdAt: user.createdAt }).from(user).where(eq(user.id, ownerId)).get();
  const young = !owner || now.getTime() - owner.createdAt.getTime() < NEW_ACCOUNT_DAYS * 24 * 60 * 60 * 1000;
  return young ? Math.min(config.emailMonthlyCap, NEW_ACCOUNT_CAP) : config.emailMonthlyCap;
}

/** The link in an "ask by email" message: the chosen form, or the main one if it was deleted. */
export function askLink(config: Config, p: Pick<Project, "slug">, settings: ProjectSettings, form: string, emailId: string): string {
  const extra = form === "main" ? undefined : settings.forms.find((f) => f.id === form);
  return `${config.publicUrl}/c/${p.slug}${extra ? `/${extra.slug}` : ""}?r=${emailId}`;
}

/**
 * Sends every due email. Safe to run often (every few minutes on Node, hourly cron on Workers).
 * `only` limits it to some emails, to send what someone just queued right away.
 */
export async function processDueEmails(
  db: Database,
  config: Config,
  box: SecretBox,
  deps: EmailDeps,
  now = new Date(),
  limit = 50,
  only?: string[],
): Promise<Record<"sent" | "skipped" | "failed", number>> {
  const counts = { sent: 0, skipped: 0, failed: 0 };
  const due = await db
    .select({ e: scheduledEmail, p: project, ownerSuspendedAt: user.suspendedAt })
    .from(scheduledEmail)
    .innerJoin(project, eq(project.id, scheduledEmail.projectId))
    .innerJoin(user, eq(user.id, project.ownerId))
    .where(and(eq(scheduledEmail.status, "pending"), lte(scheduledEmail.sendAt, now), only ? inArray(scheduledEmail.id, only) : undefined))
    .orderBy(scheduledEmail.sendAt)
    .limit(limit)
    .all();

  for (const { e, p, ownerSuspendedAt } of due) {
    const mark = async (status: "sent" | "skipped" | "failed", note: string | null, viaInstance = false) => {
      await db
        .update(scheduledEmail)
        .set({ status, note, viaInstance, sentAt: status === "sent" ? now : null })
        .where(eq(scheduledEmail.id, e.id))
        .run();
      counts[status]++;
    };
    if (p.takenDownAt || ownerSuspendedAt) {
      await mark("skipped", p.takenDownAt ? "The project was taken down" : "The owner's account is suspended");
      continue;
    }
    const settings = projectSettings(p);
    const s = settings.sales;
    const isThanks = e.kind === "thanks";
    const isInvite = e.kind === "invite";
    /** Sent from the inbox by the team, with their own words: not tied to sale emails being on. */
    const isAsk = e.kind === "ask" || e.kind === "ask_reminder";

    // An invitation to join the project's team: only while it's still open.
    let invite: { role: string; link: string; inviter: string | null } | null = null;
    if (isInvite) {
      const m = e.sourceEventId
        ? await db
            .select({ role: projectMember.role, token: projectMember.inviteToken, inviter: user.name })
            .from(projectMember)
            .leftJoin(user, eq(user.id, projectMember.invitedBy))
            .where(and(eq(projectMember.id, e.sourceEventId), eq(projectMember.projectId, p.id)))
            .get()
        : undefined;
      if (!m?.token) {
        await mark("skipped", "The invitation was accepted or taken back");
        continue;
      }
      invite = { role: m.role, link: `${config.publicUrl}/app/invite/${m.token}`, inviter: m.inviter ?? null };
    }

    // A thank-you belongs to one response: use the form it came from, and its reward.
    let thanks: { form: FormSettings; isPrivate: boolean; reward: { message: string; code: string } | null } | null = null;
    if (isThanks) {
      const t = e.sourceEventId
        ? await db
            .select({ formId: testimonial.formId, kind: testimonial.kind, rewarded: testimonial.rewarded })
            .from(testimonial)
            .where(and(eq(testimonial.id, e.sourceEventId), eq(testimonial.projectId, p.id)))
            .get()
        : undefined;
      const form = (t?.formId && settings.forms.find((f) => f.id === t.formId)) || settings.form;
      const rewardByEmail = !!t?.rewarded && form.reward.enabled && form.reward.delivery !== "page";
      const isPrivate = t?.kind === "feedback";
      if (!rewardByEmail && !(form.confirmationEmail && !isPrivate)) {
        await mark("skipped", "Confirmation emails are turned off");
        continue;
      }
      thanks = { form, isPrivate, reward: rewardByEmail ? { message: form.reward.message, code: form.reward.code } : null };
    } else if (!isInvite && !isAsk && !s.enabled) {
      await mark("skipped", "Sale emails are turned off");
      continue;
    }
    if (e.kind === "reminder" && !s.reminder) {
      await mark("skipped", "Reminders are turned off");
      continue;
    }
    if (await hasOptedOut(db, p.id, e.toEmail)) {
      await mark("skipped", "Unsubscribed");
      continue;
    }
    if (!isThanks && !isInvite && (await hasTestimonialFrom(db, p.id, e.toEmail))) {
      await mark("skipped", "Already left a testimonial");
      continue;
    }

    // Their own sender first (no limit), then the server's (monthly cap).
    const via = await emailFor(db, box, config, deps, p.id);
    if (!via) {
      await mark("failed", "No email sender: connect your own email in Connections.");
      continue;
    }
    const sender: EmailSender = via.sender;
    const from = formatFrom(s.fromName || p.name, via.address);
    const viaInstance = !via.own;
    const cap = viaInstance ? await instanceMonthlyCap(db, config, p.ownerId, now) : 0;
    if (cap > 0 && (await instanceSentThisMonth(db, p.ownerId, now)) >= cap) {
      await mark("skipped", `Monthly limit of ${cap} emails reached. Connect your own email for unlimited.`);
      continue;
    }

    const ask = isAsk ? (e.details ?? settings.ask) : null;
    const email = invite
      ? inviteEmail({ projectName: p.name, inviter: invite.inviter, role: invite.role, link: invite.link })
      : ask
      ? testimonialRequestEmail({
          projectName: p.name,
          firstName: e.toName?.split(/\s+/)[0] ?? null,
          subject: ask.subject,
          message: ask.message,
          link: askLink(config, p, settings, ask.form, e.id),
          unsubscribeUrl: `${config.publicUrl}/u/${e.id}`,
          reminder: e.kind === "ask_reminder",
          why: "asked",
        })
      : thanks
      ? confirmationEmail({
          projectName: p.name,
          firstName: greetingName(e.toName),
          message: thanks.form.thankYou,
          wallUrl: `${config.publicUrl}/w/${p.slug}`,
          unsubscribeUrl: `${config.publicUrl}/u/${e.id}`,
          isPrivate: thanks.isPrivate,
          reward: thanks.reward,
        })
      : testimonialRequestEmail({
      projectName: p.name,
      firstName: e.toName?.split(/\s+/)[0] ?? null,
      subject: s.subject,
      message: s.message,
      link: `${config.publicUrl}/c/${p.slug}?r=${e.id}`,
      unsubscribeUrl: `${config.publicUrl}/u/${e.id}`,
      reminder: e.kind === "reminder",
    });
    const result = await sender.send({
      from,
      to: e.toEmail,
      ...email,
      headers: {
        "List-Unsubscribe": `<${config.publicUrl}/u/${e.id}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });

    if (!result.ok) {
      await mark("failed", result.error.slice(0, 300), viaInstance);
      continue;
    }
    await mark("sent", null, viaInstance);
    if (e.kind === "ask" && ask?.reminder) {
      await db
        .insert(scheduledEmail)
        .values({
          id: crypto.randomUUID(),
          projectId: p.id,
          kind: "ask_reminder",
          toEmail: e.toEmail,
          toName: e.toName,
          sendAt: new Date(now.getTime() + ASK_REMINDER_DAYS * DAY),
          // One reminder per request, even if this runs twice.
          sourceEventId: e.id,
          details: ask,
        })
        .onConflictDoNothing()
        .run();
    }
    if (e.kind === "request" && s.reminder) {
      await db
        .insert(scheduledEmail)
        .values({
          id: crypto.randomUUID(),
          projectId: p.id,
          kind: "reminder",
          toEmail: e.toEmail,
          toName: e.toName,
          sendAt: new Date(now.getTime() + s.reminderDays * DAY),
          sourceEventId: e.sourceEventId,
        })
        .onConflictDoNothing()
        .run();
    }
  }
  return counts;
}
