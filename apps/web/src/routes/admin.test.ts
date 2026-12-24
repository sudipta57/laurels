import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { user, waitlist } from "@laurels/db";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";

const ADMIN = "owner@example.test";
const PASSWORD = "password-123456";
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

/** A server before launch, with its admin signed in and three people on the waitlist. */
async function setup() {
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp({ WAITLIST: "on", ADMIN_EMAILS: ADMIN, EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>" }, { email: { instance: sender, byo: () => sender } });
  const admin = await t.signUpAdmin(ADMIN);
  for (const [i, email] of ["ana@example.test", "ben@example.test", "cy@example.test"].entries()) {
    await t.db.insert(waitlist).values({ id: `w${i}`, email, name: i === 0 ? "Ana Lima" : null, source: i === 2 ? "producthunt" : null, createdAt: new Date(Date.UTC(2026, 11, 1 + i)) }).run();
  }
  sent.length = 0;
  return { t, admin, sent };
}

const signUp = (t: ReturnType<typeof makeTestApp>, email: string) => t.req("/api/auth/sign-up/email", { json: { name: "New", email, password: PASSWORD } });

describe("the admin dashboard's API", () => {
  it("is only for admins, signed in from a browser", async () => {
    const { t, admin } = await setup();
    expect((await t.req("/api/admin/overview", { cookie: admin })).status).toBe(200);
    expect(await (await t.req("/api/me", { cookie: admin })).json()).toMatchObject({ admin: true });

    // An admin's API key doesn't open it.
    const key = ((await (await t.req("/api/keys", { json: { name: "CLI" }, cookie: admin })).json()) as { token: string }).token;
    expect((await t.req("/api/admin/overview", { headers: { Authorization: `Bearer ${key}` } })).status).toBe(404);

    // Nor does an ordinary account (made while the server was open).
    t.config.waitlist = false;
    const other = await t.signUp("someone@example.test");
    expect((await t.req("/api/admin/overview", { cookie: other })).status).toBe(404);
    expect(await (await t.req("/api/me", { cookie: other })).json()).toMatchObject({ admin: false });
  });

  it("sums things up", async () => {
    const { t, admin } = await setup();
    const o = (await (await t.req("/api/admin/overview", { cookie: admin })).json()) as Record<string, any>;
    expect(o.waitlist).toMatchObject({ total: 3, invited: 0 });
    expect(o.waitlist.sources).toEqual(expect.arrayContaining([{ source: "producthunt", n: 1 }]));
    expect(o.accounts.total).toBe(1);
    expect(o.settings).toMatchObject({ signupMode: "waitlist", signupModeFrom: "env" });
  });

  it("lists the waitlist with places in line, and finds people", async () => {
    const { t, admin } = await setup();
    const all = (await (await t.req("/api/admin/waitlist", { cookie: admin })).json()) as { total: number; rows: { email: string; position: number }[] };
    expect(all.total).toBe(3);
    expect(all.rows.map((r) => [r.email, r.position])).toEqual([["ana@example.test", 1], ["ben@example.test", 2], ["cy@example.test", 3]]);
    const found = (await (await t.req("/api/admin/waitlist?q=product", { cookie: admin })).json()) as typeof all;
    expect(found.rows.map((r) => [r.email, r.position])).toEqual([["cy@example.test", 3]]);
    const newest = (await (await t.req("/api/admin/waitlist?sort=newest&limit=1", { cookie: admin })).json()) as typeof all;
    expect(newest).toMatchObject({ total: 3, rows: [{ email: "cy@example.test" }] });
  });

  it("invites the next in line, who can then make an account and, once confirmed, use the app", async () => {
    const { t, admin, sent } = await setup();
    const res = await t.req("/api/admin/waitlist/invite", { json: { next: 2 }, cookie: admin });
    expect(await res.json()).toMatchObject({ invited: 2, emailed: 2, failed: [] });
    expect(sent.map((m) => m.to)).toEqual(["ana@example.test", "ben@example.test"]);
    expect(sent[0]!.text).toContain("Hi Ana");
    expect(sent[0]!.text).toContain("http://localhost:3000/app/?signup");

    // Still waiting: no account.
    expect((await signUp(t, "cy@example.test")).status).toBe(403);
    // Invited: an account, but the app waits for a confirmed address.
    const made = await signUp(t, "ana@example.test");
    expect(made.status).toBe(200);
    const cookie = cookieOf(made);
    expect((await t.req("/api/me", { cookie })).status).toBe(200);
    const early = await t.req("/api/projects", { cookie });
    expect(early.status).toBe(403);
    expect(await early.json()).toMatchObject({ code: "verify-email" });
    await t.db.update(user).set({ emailVerified: true }).where(eq(user.email, "ana@example.test")).run();
    expect((await t.req("/api/projects", { cookie })).status).toBe(200);

    // Taking the invitation back shuts them out again.
    await t.req("/api/admin/waitlist/uninvite", { json: { ids: ["w0"] }, cookie: admin });
    expect((await t.req("/api/projects", { cookie })).status).toBe(403);

    const actions = (await (await t.req("/api/admin/actions", { cookie: admin })).json()) as { action: string; target: string; adminEmail: string }[];
    expect(actions.map((a) => [a.action, a.target])).toEqual([["waitlist.uninvite", "ana@example.test"], ["waitlist.invite", "2 people"]]);
    expect(actions[0]!.adminEmail).toBe(ADMIN);
  });

  it("invites picked people, and resends to someone already invited", async () => {
    const { t, admin, sent } = await setup();
    await t.req("/api/admin/waitlist/invite", { json: { ids: ["w2"] }, cookie: admin });
    await t.req("/api/admin/waitlist/invite", { json: { ids: ["w2"] }, cookie: admin });
    expect(sent.map((m) => m.to)).toEqual(["cy@example.test", "cy@example.test"]);
    const row = await t.db.select().from(waitlist).where(eq(waitlist.id, "w2")).get();
    expect(row?.invitedAt).toBeInstanceOf(Date);
  });

  it("opens sign-up for everyone with the launch switch, and closes it again", async () => {
    const { t, admin } = await setup();
    expect((await signUp(t, "early@example.test")).status).toBe(403);
    const opened = await t.req("/api/admin/settings", { method: "PUT", json: { signupMode: "open" }, cookie: admin });
    expect(await opened.json()).toMatchObject({ signupMode: "open", signupModeFrom: "dashboard" });
    expect(await (await t.req("/api/config")).json()).toMatchObject({ waitlist: false });
    expect((await signUp(t, "early@example.test")).status).toBe(200);
    expect((await t.req("/")).headers.get("content-type")).toContain("html");

    await t.req("/api/admin/settings", { method: "PUT", json: { signupMode: "waitlist" }, cookie: admin });
    expect((await signUp(t, "late@example.test")).status).toBe(403);
    expect((await t.req("/api/admin/settings", { method: "PUT", json: { signupMode: "everyone" }, cookie: admin })).status).toBe(400);
  });

  it("exports the list without letting a cell run as a formula, and removes people", async () => {
    const { t, admin } = await setup();
    await t.db.update(waitlist).set({ name: "=HYPERLINK(\"x\")" }).where(eq(waitlist.id, "w1")).run();
    const csv = await (await t.req("/api/admin/waitlist.csv", { cookie: admin })).text();
    expect(csv.split("\r\n")[0]).toBe("position,email,name,note,source,joined,welcomed,invited");
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect((await t.req("/api/admin/waitlist/w1", { method: "DELETE", cookie: admin })).status).toBe(204);
    expect(await t.db.select().from(waitlist).all()).toHaveLength(2);
  });
});
