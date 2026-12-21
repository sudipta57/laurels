import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { testimonial } from "@laurels/db";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";

const REWARD = { enabled: true, message: "20% off your next order.", code: "THANKS20" };

async function setup(reward: Record<string, unknown> = {}, form: Record<string, unknown> = {}) {
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp({ EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>" }, { email: { instance: sender, byo: () => sender } });
  const cookie = await t.signUp();
  const p = await t.createProject(cookie);
  const res = await t.req(`/api/projects/${p.id}`, { method: "PATCH", json: { settings: { form: { reward: { ...REWARD, ...reward }, ...form } } }, cookie });
  expect(res.status).toBe(200);
  const submit = async (fields: Record<string, string>) => {
    const res = await t.req(`/c/${p.slug}`, { form: fields });
    expect(res.status).toBe(303);
    return res.headers.get("location")!;
  };
  const page = async (path: string) => (await t.req(path)).text();
  const inbox = async () => (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { id: string; authorName: string; rewarded: boolean; kind: string }[];
  return { t, p, cookie, sent, submit, page, inbox };
}

const testimonialForm = { authorName: "Ana Lee", authorEmail: "ana@example.test", text: "Love it", rating: "5", consent: "true" };

describe("rewards", () => {
  it("are announced on the form, for everyone who answers", async () => {
    const { p, page } = await setup({ delivery: "email" });
    const html = await page(`/c/${p.slug}`);
    expect(html).toContain("Everyone who answers gets a thank-you:");
    expect(html).toContain("20% off your next order.");
    expect(html).toContain("Leave your email address to get it.");
  });

  it("show the code on the thank-you page only to the person who just answered", async () => {
    const { p, submit, page, inbox } = await setup();
    const location = await submit(testimonialForm);
    expect(location).toMatch(new RegExp(`^/c/${p.slug}/thanks\\?r=[0-9a-f-]{36}$`));
    const html = await page(location);
    expect(html).toContain("Your thank-you");
    expect(html).toContain("THANKS20");
    // The plain thank-you page, or a made-up id, shows nothing.
    expect(await page(`/c/${p.slug}/thanks`)).not.toContain("THANKS20");
    expect(await page(`/c/${p.slug}/thanks?r=00000000-0000-4000-8000-000000000000`)).not.toContain("THANKS20");
    expect((await inbox())[0]).toMatchObject({ authorName: "Ana Lee", rewarded: true });
  });

  it("stop showing the code after two hours", async () => {
    const { t, submit, page } = await setup();
    const location = await submit(testimonialForm);
    const id = new URL(location, "http://x").searchParams.get("r")!;
    await t.db.update(testimonial).set({ createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000) }).where(eq(testimonial.id, id)).run();
    expect(await page(location)).not.toContain("THANKS20");
  });

  it("go to private feedback too, so a low rating gets the same thank-you", async () => {
    const { submit, page, inbox } = await setup();
    const location = await submit({ mode: "feedback", rating: "1", feedback: "Too slow", fbName: "Kim" });
    expect(location).toContain("private=1");
    expect(await page(location)).toContain("THANKS20");
    expect((await inbox())[0]).toMatchObject({ kind: "feedback", rewarded: true });
  });

  it("can be emailed, to feedback givers as well, with the code", async () => {
    const { t, submit, page, sent } = await setup({ delivery: "email" });
    const location = await submit(testimonialForm);
    const html = await page(location);
    expect(html).not.toContain("THANKS20");
    expect(html).toContain("Your thank-you is on its way to your inbox.");
    await submit({ mode: "feedback", rating: "2", feedback: "Meh", fbName: "Kim Park", fbEmail: "kim@example.test" });
    expect(await t.runEmailJob(new Date(Date.now() + 1000))).toMatchObject({ sent: 2 });
    const ana = sent.find((m) => m.to === "ana@example.test")!;
    expect(ana.subject).toBe("Your thank-you from Acme");
    expect(ana.text).toContain("Your thank-you: 20% off your next order.");
    expect(ana.text).toContain("Code: THANKS20");
    const kim = sent.find((m) => m.to === "kim@example.test")!;
    expect(kim.text).toContain("Code: THANKS20");
    expect(kim.text).toContain("Only our team reads your feedback.");
    expect(kim.text).not.toContain("/w/");
  });

  it("are labelled on the wall, with a note under its rating", async () => {
    const { t, p, cookie, submit, page, inbox } = await setup();
    await submit(testimonialForm);
    const [item] = await inbox();
    await t.req(`/api/testimonials/${item!.id}`, { method: "PATCH", json: { status: "approved" }, cookie });
    const html = await page(`/w/${p.slug}`);
    expect(html).toContain('<p class="lw-reward">Got a thank-you reward</p>');
    expect(html).toContain('<p class="reward-note">Some reviewers got a thank-you reward.</p>');
    const api = (await (await t.req(`/api/public/walls/${p.slug}`)).json()) as { testimonials: { rewarded: boolean }[] };
    expect(api.testimonials[0]!.rewarded).toBe(true);
  });

  it("can be marked by hand for testimonials collected elsewhere", async () => {
    const { t, p, cookie, inbox } = await setup({ enabled: false });
    await t.req(`/api/projects/${p.id}/import/rows`, { json: { rows: [{ authorName: "Lee", text: "Got a free month for this" }] }, cookie });
    const [item] = await inbox();
    expect(item!.rewarded).toBe(false);
    await t.req(`/api/testimonials/${item!.id}`, { method: "PATCH", json: { rewarded: true }, cookie });
    expect((await inbox())[0]!.rewarded).toBe(true);
  });

  it("are left alone when turned off, and confirmation emails still follow their own form", async () => {
    const { t, p, cookie, submit, page, sent } = await setup({ enabled: false });
    // An extra form with confirmation emails on, while the main form has them off.
    await t.req(`/api/projects/${p.id}`, {
      method: "PATCH",
      json: { settings: { forms: [{ id: "launch1", name: "Launch", slug: "launch", confirmationEmail: true, thankYou: "Launch thanks!" }] } },
      cookie,
    });
    const location = await submit(testimonialForm);
    expect(location).not.toContain("r=");
    expect(await page(location)).not.toContain("Your thank-you");
    await t.req(`/c/${p.slug}/launch`, { form: { ...testimonialForm, authorEmail: "lee@example.test" } });
    await t.runEmailJob(new Date(Date.now() + 1000));
    expect(sent.map((m) => [m.to, m.subject])).toEqual([["lee@example.test", "Thank you from Acme"]]);
    expect(sent[0]!.text).toContain("Launch thanks!");
  });
});
