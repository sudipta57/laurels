import { describe, expect, it } from "vitest";
import type { EmailMessage, EmailSender } from "../email.ts";
import { makeTestApp } from "../test/harness.ts";
import { oauthClient, oauthConsent } from "@laurels/db";

const PASSWORD = "password-123456";

function withEmail() {
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { ok: true }) };
  const t = makeTestApp({ EMAIL_PROVIDER: "log", EMAIL_FROM: "Laurels <hello@laurels.test>" }, { email: { instance: sender, byo: () => sender } });
  return { t, sent };
}

const signIn = (t: ReturnType<typeof makeTestApp>, email: string, password: string) =>
  t.req("/api/auth/sign-in/email", { json: { email, password } });

describe("account", () => {
  it("resets a forgotten password with an emailed link, and signs out every device and API key", async () => {
    const { t, sent } = withEmail();
    const old = await t.signUp("ana@example.test");
    expect(((await (await t.req("/api/config")).json()) as { passwordReset: boolean }).passwordReset).toBe(true);

    const ask = await t.req("/api/auth/request-password-reset", { json: { email: "ana@example.test", redirectTo: "/app/reset-password" } });
    expect(ask.status).toBe(200);
    // Nobody learns whether an address has an account: unknown ones get the same answer and no email.
    expect((await t.req("/api/auth/request-password-reset", { json: { email: "nobody@example.test", redirectTo: "/app/reset-password" } })).status).toBe(200);
    expect(sent).toHaveLength(1);
    const mail = sent[0]!;
    expect(mail).toMatchObject({ to: "ana@example.test", subject: "Reset your Laurels password", from: '"Laurels" <hello@laurels.test>' });

    // The link checks the token, then sends them to the dashboard's reset page with it.
    const link = mail.text.match(/https?:\/\/\S+/)![0];
    const visit = await t.req(new URL(link).pathname + new URL(link).search);
    expect(visit.status).toBe(302);
    const token = new URL(visit.headers.get("location")!, "http://x").searchParams.get("token")!;
    expect(token).toBeTruthy();

    // An API key made before the reset.
    const made = await t.req("/api/keys", { json: { name: "Zapier" }, cookie: old });
    expect(made.status).toBe(201);
    const { token: key } = (await made.json()) as { token: string };
    expect((await t.req("/api/projects", { headers: { Authorization: `Bearer ${key}` } })).status).toBe(200);
    // And a connected AI app.
    await t.db.insert(oauthClient).values({ id: "c1", clientId: "ai-app", redirectUris: ["https://ai.example/cb"] } as typeof oauthClient.$inferInsert).run();
    let current = PASSWORD;
    const signInCookie = async () => (await signIn(t, "ana@example.test", current)).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const apps = async () => (await (await t.req("/api/ai-apps", { cookie: await signInCookie() })).json()) as unknown[];
    const ana = (await (await t.req("/api/auth/get-session", { cookie: old })).json()) as { user: { id: string } };
    await t.db.insert(oauthConsent).values({ id: "k1", clientId: "ai-app", userId: ana.user.id, scopes: ["laurels"] }).run();
    expect(await apps()).toHaveLength(1);

    expect((await t.req("/api/auth/reset-password", { json: { newPassword: "a-new-password-1", token } })).status).toBe(200);
    // The key stops working too.
    expect((await t.req("/api/projects", { headers: { Authorization: `Bearer ${key}` } })).status).toBe(401);
    current = "a-new-password-1";
    expect(await apps()).toEqual([]);
    expect((await signIn(t, "ana@example.test", PASSWORD)).status).toBe(401);
    expect((await signIn(t, "ana@example.test", "a-new-password-1")).status).toBe(200);
    // The old session is gone, and the link can't be used twice.
    expect((await t.req("/api/projects", { cookie: old })).status).toBe(401);
    expect((await t.req("/api/auth/reset-password", { json: { newPassword: "another-one-22", token } })).status).toBe(400);
  });

  it("says when the server can't send reset emails", async () => {
    const t = makeTestApp();
    expect(((await (await t.req("/api/config")).json()) as { passwordReset: boolean }).passwordReset).toBe(false);
  });

  it("changes the name and password", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp("bo@example.test");
    expect((await t.req("/api/auth/update-user", { json: { name: "Bo Diaz" }, cookie })).status).toBe(200);
    expect(((await (await t.req("/api/me", { cookie })).json()) as { name: string }).name).toBe("Bo Diaz");
    expect((await t.req("/api/auth/change-password", { json: { currentPassword: "wrong-password", newPassword: "fresh-password-1" }, cookie })).status).toBe(400);
    expect((await t.req("/api/auth/change-password", { json: { currentPassword: PASSWORD, newPassword: "fresh-password-1" }, cookie })).status).toBe(200);
    expect((await signIn(t, "bo@example.test", "fresh-password-1")).status).toBe(200);
  });

  it("deletes the account with its projects, but not projects it only joined", async () => {
    const t = makeTestApp();
    const owner = await t.signUp("own@example.test");
    const theirs = await t.createProject(owner);
    const me = await t.signUp("me@example.test");
    const mine = await t.createProject(me);
    // Add me to the other project as an editor.
    const inv = (await (await t.req(`/api/projects/${theirs.id}/members`, { json: { email: "me@example.test", role: "editor" }, cookie: owner })).json()) as { inviteUrl: string };
    expect((await t.req(`/api/invites/${inv.inviteUrl.split("/").pop()}/accept`, { method: "POST", cookie: me })).status).toBe(200);
    await t.req(`/api/projects/${mine.id}/import/rows`, { json: { rows: [{ authorName: "Cy", text: "Lovely tool" }] }, cookie: me });
    await t.req("/api/keys", { json: { name: "Script" }, cookie: me });

    // The password is checked first.
    expect((await t.req("/api/auth/delete-user", { json: { password: "wrong-password" }, cookie: me })).status).toBe(400);
    expect((await t.req("/api/auth/delete-user", { json: { password: PASSWORD }, cookie: me })).status).toBe(200);

    expect((await signIn(t, "me@example.test", PASSWORD)).status).toBe(401);
    expect((await t.req(`/api/projects/${mine.id}`, { cookie: owner })).status).toBe(404);
    const team = (await (await t.req(`/api/projects/${theirs.id}/members`, { cookie: owner })).json()) as { members: unknown[] };
    expect(team.members).toHaveLength(0);
    expect((await t.req(`/api/projects/${theirs.id}`, { cookie: owner })).status).toBe(200);
  });
});
