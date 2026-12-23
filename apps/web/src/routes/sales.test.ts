import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { project } from "@laurels/db";
import type { EmailMessage, EmailSender } from "../email.ts";
import { hmacHex } from "../secrets.ts";
import { makeTestApp } from "../test/harness.ts";

const SECRET = "whsec_testsecret1234567890";
const DAY = 86_400_000;

function capture() {
  const instance: EmailMessage[] = [];
  const byo: { key: string; msg: EmailMessage }[] = [];
  const mk = (push: (m: EmailMessage) => void): EmailSender => ({ send: async (m) => (push(m), { ok: true }) });
  return { instance, byo, deps: { instance: mk((m) => instance.push(m)), byo: (key: string) => mk((m) => byo.push({ key, msg: m })) } };
}

async function setup(env: Record<string, string> = {}) {
  const mail = capture();
  const t = makeTestApp({ EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>", ...env }, { email: mail.deps });
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { sales: { enabled: true, delayDays: 2 } } }, cookie });
  expect((await t.req(`/api/projects/${p.id}/sales/secrets`, { method: "PUT", json: { stripeWebhookSecret: SECRET }, cookie })).status).toBe(204);

  let n = 0;
  const sale = async (email: string, name: string | null = "Ana Lee", eventId = `evt_${++n}`, secret = SECRET) => {
    const body = JSON.stringify({ id: eventId, type: "checkout.session.completed", data: { object: { payment_status: "paid", customer_details: { email, name } } } });
    const ts = Math.floor(Date.now() / 1000);
    return t.app.request(`http://localhost:3000/webhooks/stripe/${p.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${ts},v1=${await hmacHex(secret, `${ts}.${body}`)}` },
      body,
    });
  };
  return { t, cookie, p, mail, sale };
}

describe("sale emails", () => {
  it("stores the Stripe secret encrypted and never returns it", async () => {
    const { t, cookie, p } = await setup();
    const info = await (await t.req(`/api/projects/${p.id}/sales`, { cookie })).text();
    expect(JSON.parse(info)).toMatchObject({ stripeConnected: true, webhookUrl: `http://localhost:3000/webhooks/stripe/${p.id}`, monthlyCap: 10 });
    expect(info).not.toContain("whsec_");
    const row = await t.db.select().from(project).where(eq(project.id, p.id)).get();
    expect(row!.stripeWebhookSecret).toMatch(/^v1:/);
    expect(row!.stripeWebhookSecret).not.toContain("testsecret");
  });

  it("rejects bad signatures and handles retried events once", async () => {
    const { sale } = await setup();
    expect((await sale("ana@example.test", "Ana", "evt_x", "whsec_wrongwrongwrong")).status).toBe(400);
    expect(await (await sale("ana@example.test", "Ana", "evt_x")).json()).toMatchObject({ result: "scheduled" });
    expect(await (await sale("ana@example.test", "Ana", "evt_x")).json()).toMatchObject({ result: "recently-asked" });
  });

  it("sends after the delay, then one reminder, with unsubscribe headers", async () => {
    const { t, p, mail, sale } = await setup();
    await sale("Ana@Example.test");
    expect((await t.runEmailJob(new Date())).sent).toBe(0); // not due yet (2 days)

    const in2 = new Date(Date.now() + 2 * DAY + 1000);
    expect(await t.runEmailJob(in2)).toMatchObject({ sent: 1 });
    const first = mail.instance[0]!;
    expect(first.to).toBe("ana@example.test");
    expect(first.from).toBe('"Acme" <hello@laurels.test>');
    expect(first.text).toContain("Hi Ana,");
    expect(first.text).toMatch(new RegExp(`/c/${p.slug}\\?r=[0-9a-f-]{36}`));
    expect(first.headers!["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

    // The link fills in the buyer's details without putting them in the URL.
    const link = first.text.match(/(\/c\/\S+\?r=\S+)/)![1]!;
    expect(await (await t.req(link)).text()).toContain('value="ana@example.test"');

    const in7 = new Date(in2.getTime() + 5 * DAY + 1000);
    expect(await t.runEmailJob(in7)).toMatchObject({ sent: 1 });
    expect(mail.instance[1]!.subject).toMatch(/^Reminder: /);
    expect(await t.runEmailJob(new Date(in7.getTime() + 30 * DAY))).toMatchObject({ sent: 0 });
  });

  it("skips the reminder once they've left a testimonial", async () => {
    const { t, p, mail, sale } = await setup();
    await sale("ana@example.test");
    await t.runEmailJob(new Date(Date.now() + 2 * DAY + 1000));
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", authorEmail: "ANA@example.test", text: "Love it", consent: "true" } });
    expect(await t.runEmailJob(new Date(Date.now() + 8 * DAY))).toMatchObject({ sent: 0, skipped: 1 });
    expect(mail.instance).toHaveLength(1);
  });

  it("honours one-click unsubscribe from mail apps", async () => {
    const { t, cookie, p, mail, sale } = await setup();
    await sale("ana@example.test");
    await t.runEmailJob(new Date(Date.now() + 2 * DAY + 1000));
    const unsub = mail.instance[0]!.headers!["List-Unsubscribe"]!.slice(1, -1);
    const path = new URL(unsub).pathname;
    expect(await (await t.app.request(`http://localhost:3000${path}`)).text()).toContain("Unsubscribe</button>");
    // Mail apps POST without an Origin header.
    const res = await t.app.request(`http://localhost:3000${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    });
    expect(res.status).toBe(200);
    // The pending reminder is cancelled right away.
    expect(await t.runEmailJob(new Date(Date.now() + 10 * DAY))).toMatchObject({ sent: 0 });
    const info = (await (await t.req(`/api/projects/${p.id}/sales`, { cookie })).json()) as { recent: { kind: string; status: string; note: string | null }[] };
    expect(info.recent.find((r) => r.kind === "reminder")).toMatchObject({ status: "skipped", note: "Unsubscribed" });
    expect(await (await sale("ana@example.test", "Ana", "evt_later")).json()).toMatchObject({ result: "unsubscribed" });
  });

  it("caps the server's sender per month, but not your own email sender", async () => {
    const { t, cookie, p, mail, sale } = await setup({ EMAIL_MONTHLY_CAP: "2" });
    for (const e of ["a@x.test", "b@x.test", "c@x.test"]) await sale(e);
    const due = new Date(Date.now() + 2 * DAY + 1000);
    expect(await t.runEmailJob(due)).toMatchObject({ sent: 2, skipped: 1 });
    const info = (await (await t.req(`/api/projects/${p.id}/sales`, { cookie })).json()) as { sentThisMonth: number; recent: { note: string | null }[] };
    expect(info.sentThisMonth).toBe(2);
    expect(info.recent.some((r) => r.note?.includes("Monthly limit of 2"))).toBe(true);

    const own = await t.req(`/api/projects/${p.id}/connections/email`, { method: "PUT", json: { provider: "resend", apiKey: "re_ownkey_1234567890", from: "hi@acme.test" }, cookie });
    expect(own.status).toBe(200);
    await sale("d@x.test");
    expect(await t.runEmailJob(due)).toMatchObject({ sent: 1 });
    expect(mail.byo).toHaveLength(1);
    expect(mail.byo[0]!.key).toBe("re_ownkey_1234567890");
    expect(mail.byo[0]!.msg.from).toBe('"Acme" <hi@acme.test>');
    expect(mail.instance).toHaveLength(2);
  });

  it("does nothing when sale emails are off, and validates secrets", async () => {
    const { t, cookie, p, sale } = await setup();
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { sales: { enabled: false } } }, cookie });
    expect(await (await sale("z@x.test")).json()).toMatchObject({ result: "disabled" });
    const bad = await t.req(`/api/projects/${p.id}/sales/secrets`, { method: "PUT", json: { stripeWebhookSecret: "sk_live_oops" }, cookie });
    expect(bad.status).toBe(400);
  });

  it("sends a test email to the owner", async () => {
    const { t, cookie, p, mail } = await setup();
    const res = await t.req(`/api/projects/${p.id}/sales/test-email`, { method: "POST", cookie });
    expect(res.status).toBe(200);
    expect(mail.instance[0]!.to).toMatch(/@example\.test$/);
  });
});

describe("confirmation emails", () => {
  it("thank the person when the form asks for it, once, and only with an email", async () => {
    const { t, cookie, p, mail } = await setup();
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { sales: { enabled: false }, form: { confirmationEmail: true, thankYou: "You made our day!" } } }, cookie });
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana Lee", authorEmail: "ana@example.test", text: "Love it", consent: "true" } });
    await t.req(`/c/${p.slug}`, { form: { authorName: "No Email", text: "Also great", consent: "true" } });
    expect(await t.runEmailJob(new Date(Date.now() + 1000))).toMatchObject({ sent: 1 });
    expect(mail.instance).toHaveLength(1);
    const msg = mail.instance[0]!;
    expect(msg.to).toBe("ana@example.test");
    expect(msg.subject).toBe("Thank you from Acme");
    expect(msg.text).toContain("Hi Ana,");
    expect(msg.text).toContain("You made our day!");
    expect(msg.text).toContain(`/w/${p.slug}`);
    expect(await t.runEmailJob(new Date(Date.now() + 2000))).toMatchObject({ sent: 0 });
  });

  it("send one a day per address, with no link in the greeting, so the form can't be used to spam", async () => {
    const { t, cookie, p, mail } = await setup();
    await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { sales: { enabled: false }, form: { confirmationEmail: true } } }, cookie });
    for (const name of ["spam.example/buy", "Again", "Third"]) {
      await t.req(`/c/${p.slug}`, { form: { authorName: name, authorEmail: "Target@Example.test", text: "Love it", consent: "true" } });
    }
    await t.runEmailJob(new Date(Date.now() + 1000));
    const thanks = mail.instance.filter((m) => m.subject.startsWith("Thank you"));
    expect(thanks).toHaveLength(1);
    expect(thanks[0]!.to).toBe("target@example.test");
    expect(thanks[0]!.text).toContain("Hi,");
    expect(thanks[0]!.text).not.toContain("spam.example");
  });

  it("send nothing when confirmation emails are off", async () => {
    const { t, p, mail } = await setup();
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", authorEmail: "ana@example.test", text: "Love it", consent: "true" } });
    await t.runEmailJob(new Date(Date.now() + 1000));
    expect(mail.instance.filter((m) => m.subject.startsWith("Thank you"))).toHaveLength(0);
  });
});
