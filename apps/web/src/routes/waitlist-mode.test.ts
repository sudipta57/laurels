import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

const ADMIN = "owner@example.test";

/** Accounts made while the server was open, then the waitlist switched on. */
async function setup() {
  const t = makeTestApp({ ADMIN_EMAILS: ` ${ADMIN.toUpperCase()} , other-admin@example.test` });
  const adminCookie = await t.signUp(ADMIN);
  const userCookie = await t.signUp("someone@example.test");
  const key = ((await (await t.req("/api/keys", { json: { name: "CLI" }, cookie: userCookie })).json()) as { token: string }).token;
  t.config.waitlist = true;
  return { t, adminCookie, userCookie, key };
}

const signIn = (t: ReturnType<typeof makeTestApp>, email: string) =>
  t.req("/api/auth/sign-in/email", { json: { email, password: "password-123456" } });

describe("waitlist mode", () => {
  it("is off unless WAITLIST=on, and tells the dashboard", async () => {
    expect(makeTestApp().config.waitlist).toBe(false);
    const t = makeTestApp({ WAITLIST: "on" });
    expect(await (await t.req("/api/config")).json()).toMatchObject({ waitlist: true });
  });

  it("lets nobody but an admin make an account, not even from a script", async () => {
    const t = makeTestApp({ WAITLIST: "on", ADMIN_EMAILS: ADMIN });
    const res = await t.req("/api/auth/sign-up/email", { json: { name: "X", email: "new@example.test", password: "password-123456" } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message: string }).message).toMatch(/isn't open yet/);
    // A fresh server's admin can still make theirs.
    expect((await t.req("/api/auth/sign-up/email", { json: { name: "X", email: ADMIN, password: "password-123456" } })).status).toBe(200);
  });

  it("signs in admins only", async () => {
    const { t } = await setup();
    const admin = await signIn(t, ADMIN);
    expect(admin.status).toBe(200);
    const cookie = admin.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect((await t.req("/api/projects", { json: { name: "Mine", slug: "mine-1" }, cookie })).status).toBe(201);

    const other = await signIn(t, "someone@example.test");
    expect(other.status).toBe(403);
    expect(other.headers.getSetCookie().some((c) => c.startsWith("better-auth.session_token=") && !c.includes("Max-Age=0"))).toBe(false);
  });

  it("shuts out sessions and API keys made before it was switched on", async () => {
    const { t, adminCookie, userCookie, key } = await setup();
    expect((await t.req("/api/projects", { cookie: adminCookie })).status).toBe(200);
    const blocked = await t.req("/api/projects", { cookie: userCookie });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ code: "waitlist" });
    expect((await t.req("/api/projects", { headers: { Authorization: `Bearer ${key}` } })).status).toBe(403);
    expect((await t.req("/api/projects", { json: { name: "Nope", slug: "nope-1" }, cookie: userCookie })).status).toBe(403);
  });

  it("shuts out the AI connector for everyone but admins", async () => {
    const { t, key } = await setup();
    const res = await t.req("/mcp", {
      json: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } },
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json, text/event-stream" },
    });
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(/isn't open yet/);
  });
});
