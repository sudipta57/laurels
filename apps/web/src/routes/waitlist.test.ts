import { describe, expect, it } from "vitest";
import { waitlist } from "@laurels/db";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";
import { WAITLIST_EMAILS_PER_DAY } from "./waitlist.ts";

function setup(env: Record<string, string> = { WAITLIST: "on" }) {
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp({ EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>", ...env }, { email: { instance: sender, byo: () => sender } });
  return { t, sent };
}

describe("the waitlist", () => {
  it("takes an email, says where they are in line and sends one welcome", async () => {
    const { t, sent } = setup();
    const first = await t.req("/waitlist", { json: { email: " Ana@Example.test ", name: "Ana Lima", note: "For my bakery", source: "producthunt" } });
    expect(await first.json()).toEqual({ ok: true, position: 1 });
    const second = await t.req("/waitlist", { json: { email: "ben@example.test" } });
    expect(await second.json()).toEqual({ ok: true, position: 2 });
    await t.flush();

    const rows = await t.db.select().from(waitlist).all();
    expect(rows.find((r) => r.email === "ana@example.test")).toMatchObject({ name: "Ana Lima", note: "For my bakery", source: "producthunt" });
    expect(rows.every((r) => r.welcomedAt)).toBe(true);
    expect(sent.map((m) => m.to)).toEqual(["ana@example.test", "ben@example.test"]);
    expect(sent[0]!.subject).toBe("You're on the Laurels waitlist");
    expect(sent[0]!.text).toContain("Hi Ana, thanks");
    expect(sent[0]!.text).toContain("number 1");
  });

  it("keeps the first place and doesn't email twice when someone joins again", async () => {
    const { t, sent } = setup();
    await t.req("/waitlist", { json: { email: "ana@example.test" } });
    await t.req("/waitlist", { json: { email: "ben@example.test" } });
    expect(await (await t.req("/waitlist", { json: { email: "ANA@example.test" } })).json()).toEqual({ ok: true, position: 1 });
    await t.flush();
    expect(sent).toHaveLength(2);
    expect(await t.db.select().from(waitlist).all()).toHaveLength(2);
  });

  it("works as a plain form too", async () => {
    const { t } = setup();
    const res = await t.req("/waitlist", { form: { email: "ana@example.test" } });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/?joined=1#waitlist");
    const bad = await t.req("/waitlist", { form: { email: "nope" } });
    expect(bad.headers.get("location")).toBe("/?joined=invalid#waitlist");
  });

  it("refuses a bad address, and quietly drops bots", async () => {
    const { t, sent } = setup();
    expect((await t.req("/waitlist", { json: { email: "not-an-email" } })).status).toBe(400);
    expect(await (await t.req("/waitlist", { json: { email: "bot@example.test", website: "http://spam" } })).json()).toEqual({ ok: true, position: null });
    await t.flush();
    expect(await t.db.select().from(waitlist).all()).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("slows down one address sending many", async () => {
    const { t } = setup();
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await t.req("/waitlist", { json: { email: `p${i}@example.test` } })).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it("stops welcome emails past the daily cap, but still takes sign-ups", async () => {
    const { t, sent } = setup();
    const now = new Date();
    await t.db
      .insert(waitlist)
      .values(Array.from({ length: WAITLIST_EMAILS_PER_DAY }, (_, i) => ({ id: `w${i}`, email: `old${i}@example.test`, welcomedAt: now })))
      .run();
    const res = await t.req("/waitlist", { json: { email: "late@example.test" } });
    expect(await res.json()).toEqual({ ok: true, position: WAITLIST_EMAILS_PER_DAY + 1 });
    await t.flush();
    expect(sent).toHaveLength(0);
  });

  it("isn't there when the server is open", async () => {
    const { t } = setup({});
    expect((await t.req("/waitlist", { json: { email: "ana@example.test" } })).status).toBe(404);
  });
});
