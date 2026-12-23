import { describe, expect, it } from "vitest";
import { emailOptout, user } from "@laurels/db";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";

const DAY = 86_400_000;

type Recent = { id: string; kind: string; toEmail: string; toName: string | null; status: string; note: string | null; answered: boolean };
type Info = { template: { subject: string; message: string; form: string; reminder: boolean }; sender: string | null; monthlyCap: number; sentThisMonth: number; recent: Recent[] };

async function setup(env: Record<string, string> = {}, opts: { noSender?: boolean } = {}) {
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp(
    opts.noSender ? env : { EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>", ...env },
    { email: { instance: opts.noSender ? null : sender, byo: () => sender } },
  );
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const ask = async (json: Record<string, unknown>, who = cookie) => {
    const res = await t.req(`/api/projects/${p.id}/ask`, { json: { subject: "Got a minute?", message: "We'd love your words.", ...json }, cookie: who });
    await t.flush();
    return res;
  };
  const info = async () => (await (await t.req(`/api/projects/${p.id}/ask`, { cookie })).json()) as Info;
  return { t, p, cookie, sent, ask, info };
}

describe("ask by email", () => {
  it("sends right away with the team's words, a link that fills in the form, and an unsubscribe link", async () => {
    const { t, p, sent, ask, info } = await setup();
    const res = await ask({ people: [{ email: "Ana@Example.test", name: "Ana Lima" }], reminder: false });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ queued: 1, skipped: [] });
    expect(sent).toHaveLength(1);
    const m = sent[0]!;
    expect(m.to).toBe("ana@example.test");
    expect(m.subject).toBe("Got a minute?");
    expect(m.text).toContain("Hi Ana,");
    expect(m.text).toContain("We'd love your words.");
    expect(m.html).toContain("Acme asked you for a testimonial");
    expect(m.headers?.["List-Unsubscribe"]).toMatch(/^<http:\/\/localhost:3000\/u\/[0-9a-f-]{36}>$/);
    const link = m.text.match(/http:\/\/localhost:3000\/c\/[^\s]+/)![0];
    expect(link).toMatch(new RegExp(`/c/${p.slug}\\?r=[0-9a-f-]{36}$`));
    // The form opens with their name and email filled in.
    const form = await (await t.req(link.replace("http://localhost:3000", ""))).text();
    expect(form).toContain('value="ana@example.test"');
    expect(form).toContain('value="Ana Lima"');

    const i = await info();
    expect(i.template).toMatchObject({ subject: "Got a minute?", message: "We'd love your words.", reminder: false });
    expect(i.sender).toBe("server");
    expect(i.recent).toMatchObject([{ kind: "ask", toEmail: "ana@example.test", status: "sent", answered: false }]);
  });

  it("skips people who unsubscribed, already answered or were asked lately", async () => {
    const { t, p, sent, ask, info } = await setup();
    await t.db.insert(emailOptout).values({ projectId: p.id, email: "gone@example.test" }).run();
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ben", authorEmail: "Ben@Example.test", text: "Great", consent: "true" } });
    await ask({ people: [{ email: "cy@example.test" }] });
    sent.length = 0;
    const res = await ask({ people: [{ email: "gone@example.test" }, { email: "ben@example.test" }, { email: "cy@example.test" }, { email: "dee@example.test" }, { email: "DEE@example.test" }] });
    expect(await res.json()).toEqual({
      queued: 1,
      skipped: [
        { email: "gone@example.test", reason: "unsubscribed" },
        { email: "ben@example.test", reason: "already-left-one" },
        { email: "cy@example.test", reason: "recently-asked" },
      ],
    });
    expect(sent.map((m) => m.to)).toEqual(["dee@example.test"]);
    expect((await info()).recent.find((r) => r.toEmail === "cy@example.test")!.answered).toBe(false);
  });

  it("sends one reminder a few days later, unless they answered", async () => {
    const { t, p, sent, ask, info } = await setup();
    await ask({ people: [{ email: "a@example.test" }, { email: "b@example.test" }] });
    expect(sent).toHaveLength(2);
    expect(await t.runEmailJob(new Date(Date.now() + 2 * DAY))).toMatchObject({ sent: 0 });
    await t.req(`/c/${p.slug}`, { form: { authorName: "B", authorEmail: "b@example.test", text: "Sure", consent: "true" } });
    expect(await t.runEmailJob(new Date(Date.now() + 6 * DAY))).toMatchObject({ sent: 1, skipped: 1 });
    expect(sent[2]!.to).toBe("a@example.test");
    expect(sent[2]!.subject).toBe("Reminder: Got a minute?");
    // No second reminder.
    expect(await t.runEmailJob(new Date(Date.now() + 20 * DAY))).toMatchObject({ sent: 0 });
    const recent = (await info()).recent;
    expect(recent.find((r) => r.toEmail === "b@example.test" && r.kind === "ask")!.answered).toBe(true);
  });

  it("can cancel a reminder before it goes", async () => {
    const { t, p, cookie, ask, info } = await setup();
    await ask({ people: [{ email: "a@example.test" }] });
    const reminder = (await info()).recent.find((r) => r.kind === "ask_reminder")!;
    expect(reminder.status).toBe("pending");
    expect((await t.req(`/api/projects/${p.id}/ask/${reminder.id}`, { method: "DELETE", cookie })).status).toBe(204);
    expect((await t.req(`/api/projects/${p.id}/ask/${reminder.id}`, { method: "DELETE", cookie })).status).toBe(404);
    expect(await t.runEmailJob(new Date(Date.now() + 6 * DAY))).toMatchObject({ sent: 0 });
    expect((await info()).recent.find((r) => r.id === reminder.id)).toMatchObject({ status: "skipped", note: "Cancelled" });
  });

  it("links to the chosen form, and refuses one that doesn't exist", async () => {
    const { t, p, cookie, sent, ask } = await setup();
    const forms = [{ id: "launch1", name: "Launch", slug: "launch" }];
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { forms } }, cookie });
    await ask({ people: [{ email: "a@example.test" }], form: "launch1" });
    expect(sent[0]!.text).toMatch(new RegExp(`/c/${p.slug}/launch\\?r=`));
    expect((await ask({ people: [{ email: "b@example.test" }], form: "nope" })).status).toBe(400);
  });

  it("keeps to the monthly limit of the server's sender", async () => {
    const { sent, ask } = await setup({ EMAIL_MONTHLY_CAP: "2" });
    const people = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ email: `p${from + i}@example.test` }));
    const over = await ask({ people: people(3) });
    expect(over.status).toBe(400);
    expect(((await over.json()) as { error: string }).error).toContain("2 more emails");
    expect((await ask({ people: people(2) })).status).toBe(201);
    const none = await ask({ people: people(1, 5) });
    expect(((await none.json()) as { error: string }).error).toContain("this month's 2 emails");
    expect(sent).toHaveLength(2);
  });

  it("needs a way to send email, an editor, and good input", async () => {
    const off = await setup({}, { noSender: true });
    const res = await off.ask({ people: [{ email: "a@example.test" }] });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain("connect your own email");

    const { t, p, cookie, ask } = await setup();
    expect((await ask({ people: [] })).status).toBe(400);
    expect((await ask({ people: [{ email: "not an email" }] })).status).toBe(400);
    expect((await ask({ people: [{ email: "a@example.test" }], subject: "" })).status).toBe(400);

    const invite = await t.req(`/api/projects/${p.id}/members`, { json: { email: "view@example.test", role: "viewer" }, cookie });
    const token = ((await invite.json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    const viewer = await t.signUp("view@example.test");
    await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: viewer });
    expect((await ask({ people: [{ email: "a@example.test" }] }, viewer)).status).toBe(403);
    expect((await t.req(`/api/projects/${p.id}/ask`, { cookie: viewer })).status).toBe(403);
  });
  it("needs a confirmed address to send through the server's sender", async () => {
    const { t, sent } = await setup();
    const fresh = await t.signUp("new@example.test", { verified: false });
    const own = await t.createProject(fresh);
    const res = await t.req(`/api/projects/${own.id}/ask`, { json: { subject: "Hi", message: "Words?", people: [{ email: "stranger@example.test" }] }, cookie: fresh });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "verify-email" });
    expect(sent).toHaveLength(0);
  });
  it("gives accounts in their first week a smaller share of the server's email", async () => {
    const { t, info } = await setup();
    // Default cap is 50 a month; a new account gets 10 until it's a week old.
    expect((await info()).monthlyCap).toBe(10);
    await t.db.update(user).set({ createdAt: new Date(Date.now() - 8 * DAY) }).run();
    expect((await info()).monthlyCap).toBe(50);
  });
});
