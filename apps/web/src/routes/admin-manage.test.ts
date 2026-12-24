import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { errorLog, project, scheduledEmail, user } from "@laurels/db";
import { ERRORS_KEPT, recordError } from "../errors.ts";
import { VERSION } from "../version.ts";
import { makeTestApp } from "../test/harness.ts";

const ADMIN = "owner@example.test";
const signIn = (t: ReturnType<typeof makeTestApp>, email: string) => t.req("/api/auth/sign-in/email", { json: { email, password: "password-123456" } });

/** An open server with its admin and one ordinary account that owns a project. */
async function setup() {
  const t = makeTestApp({ ADMIN_EMAILS: ADMIN });
  const admin = await t.signUpAdmin(ADMIN);
  const cookie = await t.signUp("ana@example.test");
  const p = await t.createProject(cookie, "ana-shop");
  const ana = (await t.db.select().from(user).where(eq(user.email, "ana@example.test")).get())!;
  return { t, admin, cookie, p, ana };
}

describe("admin: accounts", () => {
  it("lists accounts with what they own, and shows one in detail", async () => {
    const { t, admin, ana } = await setup();
    const list = (await (await t.req("/api/admin/accounts?q=ana", { cookie: admin })).json()) as { total: number; rows: Record<string, unknown>[] };
    expect(list.total).toBe(1);
    expect(list.rows[0]).toMatchObject({ email: "ana@example.test", projects: 1, testimonials: 0, admin: false });
    expect(list.rows[0]!.lastSeen).toEqual(expect.any(String));
    const one = (await (await t.req(`/api/admin/accounts/${ana.id}`, { cookie: admin })).json()) as Record<string, unknown>;
    expect(one).toMatchObject({ email: "ana@example.test", signIn: ["password"], activeSessions: 1, owned: [{ slug: "ana-shop" }] });
  });

  it("suspends: signed out, no sign-in, no API key, public pages off; and lifts it", async () => {
    const { t, admin, cookie, ana } = await setup();
    const key = ((await (await t.req("/api/keys", { json: { name: "CLI" }, cookie })).json()) as { token: string }).token;
    expect((await t.req("/w/ana-shop")).status).toBe(200);

    expect((await t.req(`/api/admin/accounts/${ana.id}/suspend`, { json: {}, cookie: admin })).status).toBe(400);
    expect((await t.req(`/api/admin/accounts/${ana.id}/suspend`, { json: { reason: "Spam walls" }, cookie: admin })).status).toBe(200);

    expect((await t.req("/api/projects", { cookie })).status).toBe(401);
    const byKey = await t.req("/api/projects", { headers: { Authorization: `Bearer ${key}` } });
    expect(byKey.status).toBe(403);
    expect(await byKey.json()).toMatchObject({ code: "suspended" });
    const again = await signIn(t, "ana@example.test");
    expect(again.status).toBe(403);
    expect(((await again.json()) as { message: string }).message).toMatch(/suspended/);
    expect((await t.req("/w/ana-shop")).status).toBe(404);
    expect((await t.req("/c/ana-shop")).status).toBe(404);

    await t.req(`/api/admin/accounts/${ana.id}/unsuspend`, { json: {}, cookie: admin });
    expect((await signIn(t, "ana@example.test")).status).toBe(200);
    expect((await t.req("/w/ana-shop")).status).toBe(200);
  });

  it("won't act on an admin's account", async () => {
    const { t, admin } = await setup();
    const me = (await t.db.select().from(user).where(eq(user.email, ADMIN)).get())!;
    const res = await t.req(`/api/admin/accounts/${me.id}/suspend`, { json: { reason: "x" }, cookie: admin });
    expect(res.status).toBe(400);
    expect((await t.req(`/api/admin/accounts/${me.id}`, { method: "DELETE", json: { confirm: ADMIN }, cookie: admin })).status).toBe(400);
  });

  it("deletes an account and its projects only when the address is typed", async () => {
    const { t, admin, ana } = await setup();
    expect((await t.req(`/api/admin/accounts/${ana.id}`, { method: "DELETE", json: { confirm: "wrong@example.test" }, cookie: admin })).status).toBe(400);
    expect((await t.req(`/api/admin/accounts/${ana.id}`, { method: "DELETE", json: { confirm: "ANA@example.test" }, cookie: admin })).status).toBe(204);
    expect(await t.db.select().from(user).where(eq(user.id, ana.id)).get()).toBeUndefined();
    expect(await t.db.select().from(project).all()).toHaveLength(0);
    const actions = (await (await t.req("/api/admin/actions", { cookie: admin })).json()) as { action: string; target: string }[];
    expect(actions[0]).toMatchObject({ action: "account.delete", target: "ana@example.test" });
  });

  it("confirms an address by hand and signs someone out everywhere", async () => {
    const { t, admin, cookie, ana } = await setup();
    await t.db.update(user).set({ emailVerified: false }).where(eq(user.id, ana.id)).run();
    await t.req(`/api/admin/accounts/${ana.id}/confirm-email`, { json: {}, cookie: admin });
    expect((await t.db.select().from(user).where(eq(user.id, ana.id)).get())?.emailVerified).toBe(true);
    expect(await (await t.req(`/api/admin/accounts/${ana.id}/sign-out`, { json: {}, cookie: admin })).json()).toEqual({ signedOut: 1 });
    expect((await t.req("/api/projects", { cookie })).status).toBe(401);
  });
});

describe("admin: projects", () => {
  it("takes a project's public pages down and tells its team, then restores them", async () => {
    const { t, admin, cookie, p } = await setup();
    const list = (await (await t.req("/api/admin/projects?q=ana", { cookie: admin })).json()) as { total: number; rows: Record<string, unknown>[] };
    expect(list.rows[0]).toMatchObject({ slug: "ana-shop", ownerEmail: "ana@example.test", testimonials: 0, takenDownAt: null });

    expect((await t.req(`/api/admin/projects/${p.id}/take-down`, { json: {}, cookie: admin })).status).toBe(400);
    await t.req(`/api/admin/projects/${p.id}/take-down`, { json: { reason: "Fake reviews" }, cookie: admin });
    expect((await t.req("/w/ana-shop")).status).toBe(404);
    expect((await t.req("/w/ana-shop/embed")).status).toBe(404);
    const mine = (await (await t.req("/api/projects", { cookie })).json()) as { takenDown: { reason: string } | null }[];
    expect(mine[0]!.takenDown).toMatchObject({ reason: "Fake reviews" });
    const down = (await (await t.req("/api/admin/projects?status=down", { cookie: admin })).json()) as { total: number };
    expect(down.total).toBe(1);

    await t.req(`/api/admin/projects/${p.id}/restore`, { json: {}, cookie: admin });
    expect((await t.req("/w/ana-shop")).status).toBe(200);
  });

  it("deletes a project only when its link name is typed", async () => {
    const { t, admin, p } = await setup();
    expect((await t.req(`/api/admin/projects/${p.id}`, { method: "DELETE", json: { confirm: "nope" }, cookie: admin })).status).toBe(400);
    expect((await t.req(`/api/admin/projects/${p.id}`, { method: "DELETE", json: { confirm: "ana-shop" }, cookie: admin })).status).toBe(204);
    expect(await t.db.select().from(project).all()).toHaveLength(0);
  });
});

describe("admin: the email queue", () => {
  const queue = (t: ReturnType<typeof makeTestApp>, projectId: string, id: string, status: "pending" | "failed" | "sent", sendAt = new Date()) =>
    t.db.insert(scheduledEmail).values({ id, projectId, kind: "ask", toEmail: `${id}@example.test`, sendAt, status, note: status === "failed" ? "Bounced" : null, message: "Would you?" }).run();

  it("lists, retries failed emails and cancels waiting ones", async () => {
    const { t, admin, p } = await setup();
    await queue(t, p.id, "e1", "failed");
    await queue(t, p.id, "e2", "pending", new Date(Date.now() + 86_400_000));
    await queue(t, p.id, "e3", "sent");
    const all = (await (await t.req("/api/admin/emails", { cookie: admin })).json()) as { total: number; byStatus: Record<string, number> };
    expect(all).toMatchObject({ total: 3, byStatus: { failed: 1, pending: 1, sent: 1 } });
    const failed = (await (await t.req("/api/admin/emails?status=failed", { cookie: admin })).json()) as { rows: { id: string; note: string; projectSlug: string }[] };
    expect(failed.rows).toEqual([expect.objectContaining({ id: "e1", note: "Bounced", projectSlug: "ana-shop" })]);

    expect(await (await t.req("/api/admin/emails/retry", { json: { ids: ["e1", "e3"] }, cookie: admin })).json()).toEqual({ changed: 1 });
    expect(await (await t.req("/api/admin/emails/cancel", { json: { ids: ["e2"] }, cookie: admin })).json()).toEqual({ changed: 1 });
    const rows = await t.db.select().from(scheduledEmail).all();
    expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({ e1: "pending", e2: "skipped", e3: "sent" });
  });

  it("skips emails of taken-down projects when the job runs", async () => {
    const { t, admin, p } = await setup();
    await queue(t, p.id, "e1", "pending", new Date(Date.now() - 1000));
    await t.req(`/api/admin/projects/${p.id}/take-down`, { json: { reason: "Abuse" }, cookie: admin });
    await t.runEmailJob();
    const row = await t.db.select().from(scheduledEmail).where(eq(scheduledEmail.id, "e1")).get();
    expect(row).toMatchObject({ status: "skipped", note: "The project was taken down" });
  });
});

describe("admin: health", () => {
  it("reports the version, the last job run, table sizes and setup", async () => {
    const { t, admin } = await setup();
    await t.runEmailJob();
    const h = (await (await t.req("/api/admin/health", { cookie: admin })).json()) as Record<string, any>;
    expect(h.version).toBe(VERSION);
    expect(h.runtime).toBe("Node.js");
    expect(h.lastJob).toMatchObject({ ok: true, sent: 0 });
    expect(h.database.rows).toMatchObject({ user: 2, project: 1 });
    expect(h.database.bytes).toBeGreaterThan(0);
    expect(h.setup).toMatchObject({ signIn: ["password"], admins: 1 });
    expect(JSON.stringify(h)).not.toMatch(/secret/i);
  });

  it("keeps unexpected errors, the newest few hundred, and admins can clear them", async () => {
    const { t, admin } = await setup();
    await recordError(t.db, "GET /api/x", new Error("boom"));
    const errs = (await (await t.req("/api/admin/errors", { cookie: admin })).json()) as { source: string; message: string; stack: string }[];
    expect(errs[0]).toMatchObject({ source: "GET /api/x", message: "boom" });
    expect(errs[0]!.stack).toContain("boom");
    for (let i = 0; i < ERRORS_KEPT + 5; i++) await t.db.insert(errorLog).values({ id: `x${i}`, source: "s", message: "m", createdAt: new Date(Date.now() - (i + 10) * 1000) }).run();
    await recordError(t.db, "s", "again");
    expect((await t.db.select().from(errorLog).all()).length).toBeLessThanOrEqual(ERRORS_KEPT + 1);
    expect((await t.req("/api/admin/errors", { method: "DELETE", cookie: admin })).status).toBe(204);
    expect(await t.db.select().from(errorLog).all()).toHaveLength(0);
  });

  it("records an error a route throws, and answers with a plain 500", async () => {
    const t = makeTestApp({ ADMIN_EMAILS: ADMIN });
    t.app.get("/boom-test/:id", () => {
      throw new Error("kaboom");
    });
    const res = await t.req("/boom-test/1");
    expect(res.status).toBe(500);
    expect(await res.text()).toMatch(/went wrong/);
    await t.flush();
    // The route's pattern, not the address, so addresses with private parts aren't kept.
    expect(await t.db.select().from(errorLog).all()).toEqual([expect.objectContaining({ source: "GET /boom-test/:id", message: "kaboom" })]);
  });

  it("keeps VERSION equal to package.json", () => {
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});
