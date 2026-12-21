import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { makeTestApp, ORIGIN } from "./test/harness.ts";

type T = ReturnType<typeof makeTestApp>;
const b64u = (b: Buffer) => b.toString("base64url");
const REDIRECT = "http://127.0.0.1:33418/callback";

/** What an AI app like Claude does: register, send the person to sign in and consent, swap the code for tokens. */
async function connectApp(t: T, cookie: string) {
  const reg = await t.app.request(`${ORIGIN}/api/auth/oauth2/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ redirect_uris: [REDIRECT], client_name: "Test AI", token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
  });
  expect(reg.status).toBe(201);
  const { client_id } = (await reg.json()) as { client_id: string };
  const verifier = b64u(randomBytes(32));
  const query = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: REDIRECT,
    scope: "openid offline_access laurels",
    state: "st4te",
    code_challenge: b64u(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    resource: `${ORIGIN}/mcp`,
  });
  const authorize = await t.app.request(`${ORIGIN}/api/auth/oauth2/authorize?${query}`, { headers: { Cookie: cookie }, redirect: "manual" });
  const consentPage = new URL(authorize.headers.get("location")!, ORIGIN);
  expect(consentPage.pathname).toBe("/app/oauth/consent");
  const consent = await t.req("/api/auth/oauth2/consent", { json: { accept: true, oauth_query: consentPage.search.slice(1) }, cookie });
  const back = new URL(((await consent.json()) as { url: string }).url);
  expect(back.searchParams.get("state")).toBe("st4te");
  const token = await t.app.request(`${ORIGIN}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code")!, redirect_uri: REDIRECT, client_id, code_verifier: verifier, resource: `${ORIGIN}/mcp` }).toString(),
  });
  expect(token.status).toBe(200);
  const tokens = (await token.json()) as { access_token: string; refresh_token: string };
  return { clientId: client_id, ...tokens };
}

async function mcpClient(t: T, token: string) {
  const client = new Client({ name: "laurels-test", version: "1.0.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
      fetch: async (url, init) => t.app.request(String(url), init),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const refresh = (t: T, clientId: string, refreshToken: string) =>
  t.app.request(`${ORIGIN}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, resource: `${ORIGIN}/mcp` }).toString(),
  });

describe("OAuth sign-in for AI apps", () => {
  it("tells AI apps where to sign in", async () => {
    const t = makeTestApp();
    const prm = (await (await t.req("/.well-known/oauth-protected-resource/mcp")).json()) as Record<string, unknown>;
    expect(prm).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [`${ORIGIN}/api/auth`], scopes_supported: ["laurels"] });
    const as = (await (await t.req("/.well-known/oauth-authorization-server/api/auth")).json()) as Record<string, unknown>;
    expect(as).toMatchObject({ issuer: `${ORIGIN}/api/auth`, client_id_metadata_document_supported: true, registration_endpoint: `${ORIGIN}/api/auth/oauth2/register` });

    const res = await t.app.request(`${ORIGIN}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toBe(`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp", scope="laurels"`);
  });

  it("sends signed-out people to the dashboard to sign in first", async () => {
    const t = makeTestApp();
    const reg = await t.app.request(`${ORIGIN}/api/auth/oauth2/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redirect_uris: [REDIRECT], client_name: "Test AI", token_endpoint_auth_method: "none" }),
    });
    const { client_id } = (await reg.json()) as { client_id: string };
    const q = new URLSearchParams({ response_type: "code", client_id, redirect_uri: REDIRECT, scope: "laurels", code_challenge: "x".repeat(43), code_challenge_method: "S256" });
    const res = await t.app.request(`${ORIGIN}/api/auth/oauth2/authorize?${q}`, { redirect: "manual" });
    expect(new URL(res.headers.get("location")!, ORIGIN).pathname).toBe("/app/");
  });

  it("gives a token that works on the MCP server as that person", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp("owner@example.test");
    await t.createProject(cookie, "acme");
    const app = await connectApp(t, cookie);
    const client = await mcpClient(t, app.access_token);
    const res = (await client.callTool({ name: "list_projects", arguments: {} })) as { content: { text: string }[] };
    expect(JSON.parse(res.content[0]!.text)).toEqual([expect.objectContaining({ slug: "acme", yourRole: "owner" })]);

    const listed = (await (await t.req("/api/ai-apps", { cookie })).json()) as { clientId: string; name: string }[];
    expect(listed).toEqual([expect.objectContaining({ clientId: app.clientId, name: "Test AI" })]);
  });

  it("cuts an app off as soon as it's disconnected, refresh token included", async () => {
    const t = makeTestApp();
    const cookie = await t.signUp("owner@example.test");
    const app = await connectApp(t, cookie);
    // Refreshing swaps the refresh token for a new one; keep the new one.
    const refreshed = await refresh(t, app.clientId, app.refresh_token);
    expect(refreshed.status).toBe(200);
    const latest = (await refreshed.json()) as { refresh_token: string };

    // Someone else can't disconnect it for them.
    const stranger = await t.signUp("stranger@example.test");
    await t.req(`/api/ai-apps/${app.clientId}`, { method: "DELETE", cookie: stranger });
    expect((await (await t.req("/api/ai-apps", { cookie })).json()) as unknown[]).toHaveLength(1);

    expect((await t.req(`/api/ai-apps/${app.clientId}`, { method: "DELETE", cookie })).status).toBe(204);
    expect((await (await t.req("/api/ai-apps", { cookie })).json()) as unknown[]).toHaveLength(0);

    const res = await t.app.request(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: { Authorization: `Bearer ${app.access_token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/disconnected/);
    expect((await refresh(t, app.clientId, latest.refresh_token)).status).not.toBe(200);
  });
});
