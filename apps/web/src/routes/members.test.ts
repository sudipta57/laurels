import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { projectMember } from "@laurels/db";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";
import { INVITE_TTL_MS } from "./members.ts";

async function setup() {
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp({ EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>" }, { email: { instance: sender, byo: () => sender } });
  const owner = await t.signUp("owner@example.test");
  const p = await t.createProject(owner);
  const invite = async (email: string, role: string, cookie = owner) => t.req(`/api/projects/${p.id}/members`, { json: { email, role }, cookie });
  /** Invites, then signs that person up and accepts; returns their cookie. */
  const join = async (email: string, role: string) => {
    const res = await invite(email, role);
    expect(res.status).toBe(201);
    const { inviteUrl } = (await res.json()) as { inviteUrl: string };
    const token = inviteUrl.split("/").pop()!;
    const cookie = await t.signUp(email);
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie })).status).toBe(200);
    return cookie;
  };
  const status = async (path: string, cookie: string, init: { method?: string; json?: unknown } = {}) => (await t.req(path, { ...init, cookie })).status;
  return { t, p, owner, sent, invite, join, status };
}

describe("team members", () => {
  it("invite by email, with a link that only the invited account can accept", async () => {
    const { t, p, owner, sent, invite } = await setup();
    const res = await invite("Ed@Example.test", "editor");
    const { inviteUrl } = (await res.json()) as { inviteUrl: string };
    expect(inviteUrl).toMatch(/^http:\/\/localhost:3000\/app\/invite\/[A-Za-z0-9_-]{32}$/);
    await t.runEmailJob(new Date(Date.now() + 1000));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("ed@example.test");
    expect(sent[0]!.subject).toBe("Test invited you to Acme on Laurels");
    expect(sent[0]!.text).toContain(inviteUrl);

    const token = inviteUrl.split("/").pop()!;
    const someoneElse = await t.signUp("other@example.test");
    expect(await (await t.req(`/api/invites/${token}`, { cookie: someoneElse })).json()).toMatchObject({ projectName: "Acme", role: "editor", matches: false });
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: someoneElse })).status).toBe(403);

    const ed = await t.signUp("ed@example.test");
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: ed })).status).toBe(200);
    // The link works once.
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: ed })).status).toBe(404);
    const projects = (await (await t.req("/api/projects", { cookie: ed })).json()) as { id: string; role: string }[];
    expect(projects).toEqual([expect.objectContaining({ id: p.id, role: "editor" })]);
    // A second email isn't sent once accepted, and duplicates are refused.
    expect((await invite("ed@example.test", "viewer")).status).toBe(409);
    expect((await invite("owner@example.test", "admin")).status).toBe(400);
    const team = (await (await t.req(`/api/projects/${p.id}/members`, { cookie: owner })).json()) as { members: { status: string; inviteUrl: string | null }[] };
    expect(team.members).toEqual([expect.objectContaining({ status: "joined", inviteUrl: null })]);
  });

  it("let viewers read but not change anything", async () => {
    const { t, p, join, status } = await setup();
    const viewer = await join("vi@example.test", "viewer");
    await t.req(`/c/${p.slug}`, { form: { authorName: "Ana", text: "Great", consent: "true" } });
    const [item] = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie: viewer })).json()) as { id: string }[];
    expect(item).toBeTruthy();
    expect(await status(`/api/projects/${p.id}/stats`, viewer)).toBe(200);
    expect(await status(`/api/projects/${p.id}/export?format=json`, viewer)).toBe(200);
    expect(await status(`/api/testimonials/${item!.id}`, viewer, { method: "PATCH", json: { status: "approved" } })).toBe(403);
    expect(await status(`/api/testimonials/${item!.id}`, viewer, { method: "DELETE" })).toBe(403);
    expect(await status(`/api/projects/${p.id}`, viewer, { method: "PATCH", json: { settings: { wall: { theme: "dark" } } } })).toBe(403);
    expect(await status(`/api/projects/${p.id}/import/rows`, viewer, { json: { rows: [{ authorName: "X", text: "Y" }] } })).toBe(403);
    const team = (await (await t.req(`/api/projects/${p.id}/members`, { cookie: viewer })).json()) as { members: { inviteUrl: string | null }[] };
    expect(team.members.every((m) => m.inviteUrl === null)).toBe(true);
  });

  it("let editors manage testimonials and walls, but not the team, emails, alerts, webhooks or deleting", async () => {
    const { p, join, status } = await setup();
    const editor = await join("ed@example.test", "editor");
    expect(await status(`/api/projects/${p.id}`, editor, { method: "PATCH", json: { settings: { wall: { theme: "dark" } } } })).toBe(200);
    expect(await status(`/api/projects/${p.id}/import/rows`, editor, { json: { rows: [{ authorName: "X", text: "Y" }] } })).toBe(200);
    expect(await status(`/api/projects/${p.id}`, editor, { method: "PATCH", json: { settings: { alerts: { slackWebhookUrl: "" } } } })).toBe(403);
    expect(await status(`/api/projects/${p.id}/sales`, editor)).toBe(403);
    expect(await status(`/api/projects/${p.id}/webhooks`, editor)).toBe(403);
    expect(await status(`/api/projects/${p.id}/members`, editor, { json: { email: "x@example.test", role: "viewer" } })).toBe(403);
    expect(await status(`/api/projects/${p.id}`, editor, { method: "DELETE" })).toBe(403);
  });

  it("let admins run the team and webhooks, but only the owner deletes the project", async () => {
    const { p, owner, join, invite, status } = await setup();
    const admin = await join("ad@example.test", "admin");
    expect(await status(`/api/projects/${p.id}/webhooks`, admin)).toBe(200);
    expect((await invite("new@example.test", "viewer", admin)).status).toBe(201);
    expect(await status(`/api/projects/${p.id}`, admin, { method: "DELETE" })).toBe(403);
    expect(await status(`/api/projects/${p.id}`, owner, { method: "DELETE" })).toBe(204);
  });

  it("can be removed or leave, and then lose access; strangers never had any", async () => {
    const { t, p, owner, join, status } = await setup();
    const ed = await join("ed@example.test", "editor");
    const vi = await join("vi@example.test", "viewer");
    const team = (await (await t.req(`/api/projects/${p.id}/members`, { cookie: owner })).json()) as { members: { id: string; email: string }[] };
    const edId = team.members.find((m) => m.email === "ed@example.test")!.id;
    const viId = team.members.find((m) => m.email === "vi@example.test")!.id;
    // A viewer can't remove someone else, but can leave.
    expect(await status(`/api/projects/${p.id}/members/${edId}`, vi, { method: "DELETE" })).toBe(403);
    expect(await status(`/api/projects/${p.id}/members/${viId}`, vi, { method: "DELETE" })).toBe(204);
    expect(await status(`/api/projects/${p.id}`, vi)).toBe(404);
    // The owner promotes and removes.
    expect(await status(`/api/projects/${p.id}/members/${edId}`, owner, { method: "PATCH", json: { role: "admin" } })).toBe(200);
    expect(await status(`/api/projects/${p.id}/webhooks`, ed)).toBe(200);
    expect(await status(`/api/projects/${p.id}/members/${edId}`, owner, { method: "DELETE" })).toBe(204);
    expect(await status(`/api/projects/${p.id}`, ed)).toBe(404);
    const stranger = await t.signUp("stranger@example.test");
    expect(await status(`/api/projects/${p.id}/members`, stranger)).toBe(404);
  });
  it("expire after two weeks, and can be sent again", async () => {
    const { t, p, owner, invite } = await setup();
    const res = await invite("late@example.test", "editor");
    const { id, inviteUrl } = (await res.json()) as { id: string; inviteUrl: string };
    const token = inviteUrl.split("/").pop()!;
    await t.db.update(projectMember).set({ createdAt: new Date(Date.now() - INVITE_TTL_MS - 1000) }).where(eq(projectMember.id, id)).run();
    const late = await t.signUp("late@example.test");
    expect((await t.req(`/api/invites/${token}`, { cookie: late })).status).toBe(410);
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: late })).status).toBe(410);
    const team = (await (await t.req(`/api/projects/${p.id}/members`, { cookie: owner })).json()) as { members: { status: string }[] };
    expect(team.members).toEqual([expect.objectContaining({ status: "expired" })]);
    // Inviting again replaces it with a fresh link that works.
    const again = await invite("late@example.test", "editor");
    expect(again.status).toBe(201);
    const fresh = ((await again.json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    expect((await t.req(`/api/invites/${fresh}/accept`, { method: "POST", cookie: late })).status).toBe(200);
  });

  it("stop working once the admin who sent them is removed or demoted", async () => {
    const { t, p, owner, join, invite } = await setup();
    const ad = await join("ad@example.test", "admin");
    const team = (await (await t.req(`/api/projects/${p.id}/members`, { cookie: owner })).json()) as { members: { id: string; email: string }[] };
    const adId = team.members.find((m) => m.email === "ad@example.test")!.id;
    const fromAd = async (email: string) =>
      ((await (await invite(email, "admin", ad)).json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    const one = await fromAd("alt1@example.test");
    const two = await fromAd("alt2@example.test");
    // Demoted: their invitations no longer work.
    await t.req(`/api/projects/${p.id}/members/${adId}`, { method: "PATCH", json: { role: "viewer" }, cookie: owner });
    const alt1 = await t.signUp("alt1@example.test");
    expect((await t.req(`/api/invites/${one}/accept`, { method: "POST", cookie: alt1 })).status).toBe(410);
    // Removed: the same.
    await t.req(`/api/projects/${p.id}/members/${adId}`, { method: "DELETE", cookie: owner });
    const alt2 = await t.signUp("alt2@example.test");
    expect((await t.req(`/api/invites/${two}/accept`, { method: "POST", cookie: alt2 })).status).toBe(410);
    expect((await t.req(`/api/projects/${p.id}`, { cookie: alt2 })).status).toBe(404);
  });
  it("need the invited address to be confirmed before joining", async () => {
    const { t, p, sent, invite } = await setup();
    const { inviteUrl } = (await (await invite("new@example.test", "editor")).json()) as { inviteUrl: string };
    const token = inviteUrl.split("/").pop()!;
    // Anyone could sign up as that address; until it's confirmed, they can't join.
    const cookie = await t.signUp("new@example.test", { verified: false });
    expect(await (await t.req(`/api/invites/${token}`, { cookie })).json()).toMatchObject({ matches: true, needsVerification: true });
    const refused = await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "verify-email" });

    // The confirmation link comes by email; opening it confirms the address.
    sent.length = 0;
    expect((await t.req("/api/auth/send-verification-email", { json: { email: "new@example.test", callbackURL: `/app/invite/${token}` }, cookie })).status).toBe(200);
    const mail = sent.find((m) => m.to === "new@example.test")!;
    expect(mail.subject).toBe("Confirm your email for Laurels");
    const link = new URL(mail.text.match(/https?:\/\/\S+/)![0]);
    const visit = await t.req(link.pathname + link.search);
    expect(visit.status).toBe(302);
    expect(visit.headers.get("location")).toBe(`/app/invite/${token}`);
    expect((await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie })).status).toBe(200);
    expect((await t.req(`/api/projects/${p.id}`, { cookie })).status).toBe(200);
  });
});
