import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { makeTestApp, ORIGIN } from "./test/harness.ts";

type T = ReturnType<typeof makeTestApp>;

/** A personal API key for the account signed in with `cookie`. */
async function apiKey(t: T, cookie: string): Promise<string> {
  const res = await t.req("/api/keys", { json: { name: "MCP" }, cookie });
  expect(res.status).toBe(201);
  return ((await res.json()) as { token: string }).token;
}

/** An MCP client talking to the app in-process, on the 2026-07-28 protocol unless `legacy`. */
async function connect(t: T, key: string, legacy = false) {
  const client = new Client(
    { name: "laurels-test", version: "1.0.0" },
    legacy ? {} : { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  const transport = new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
    fetch: async (url, init) => t.app.request(String(url), init),
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
  });
  await client.connect(transport);
  return client;
}

type ToolResult = { content: { type: string; text: string }[]; isError?: boolean };
/** Calls a tool and parses its JSON answer (or returns the text when it isn't JSON). */
async function tool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const res = (await client.callTool({ name, arguments: args })) as ToolResult;
  const body = res.content[0]?.text ?? "";
  let data: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    data = JSON.parse(body);
  } catch {
    data = body;
  }
  return { isError: Boolean(res.isError), data };
}

async function setup() {
  const t = makeTestApp();
  const owner = await t.signUp("owner@example.test");
  const p = await t.createProject(owner, "acme");
  await t.req(`/c/${p.slug}`, { form: { authorName: "Ana Lee", authorEmail: "ana@example.test", text: "Signups went up after we added the wall.", rating: "5", consent: "true" } });
  await t.req(`/c/${p.slug}`, { form: { authorName: "Kim Park", text: "Quick to set up, nice support.", rating: "4", consent: "true" } });
  await t.req(`/c/${p.slug}`, { form: { mode: "feedback", rating: "2", feedback: "The export confused me" } });
  const key = await apiKey(t, owner);
  return { t, owner, p, key };
}

describe("MCP server", () => {
  it("turns away requests without a valid API key", async () => {
    const { t } = await setup();
    const none = await t.app.request(`${ORIGIN}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(none.status).toBe(401);
    expect(none.headers.get("WWW-Authenticate")).toMatch(/^Bearer /);
    const bad = await t.app.request(`${ORIGIN}/mcp`, { method: "POST", headers: { Authorization: "Bearer lw_notarealkeynotarealkey123", "Content-Type": "application/json" }, body: "{}" });
    expect(bad.status).toBe(401);
    expect(((await bad.json()) as { error: { message: string } }).error.message).toMatch(/isn't valid/);
  });

  it("lists its tools to clients on the 2026-07-28 protocol and on the 2025 one", async () => {
    const { t, key } = await setup();
    for (const legacy of [false, true]) {
      const client = await connect(t, key, legacy);
      const { tools } = await client.listTools();
      expect(tools.map((x) => x.name).sort()).toEqual(["add_testimonial", "get_numbers", "get_testimonial", "list_projects", "list_testimonials", "update_testimonial"]);
      expect(tools.find((x) => x.name === "list_projects")!.annotations?.readOnlyHint).toBe(true);
      await client.close();
    }
  });

  it("lists projects and testimonials, without emails or private feedback", async () => {
    const { t, key } = await setup();
    const client = await connect(t, key);
    const projects = await tool(client, "list_projects");
    expect(projects.data).toEqual([
      expect.objectContaining({ name: "Acme", slug: "acme", yourRole: "owner", testimonials: 3, waitingForReview: 3, wallPage: `${ORIGIN}/w/acme`, collectionLink: `${ORIGIN}/c/acme` }),
    ]);

    const all = await tool(client, "list_testimonials", { project: "acme" });
    expect(all.data.total).toBe(2);
    expect(all.data.testimonials.map((x: { author: string }) => x.author).sort()).toEqual(["Ana Lee", "Kim Park"]);
    expect(JSON.stringify(all.data)).not.toContain("ana@example.test");

    const found = await tool(client, "list_testimonials", { project: "Acme", search: "support", minRating: 4 });
    expect(found.data.testimonials.map((x: { author: string }) => x.author)).toEqual(["Kim Park"]);
    const feedback = await tool(client, "list_testimonials", { project: "acme", kind: "feedback" });
    expect(feedback.data.testimonials).toHaveLength(1);

    const missing = await tool(client, "list_testimonials", { project: "nope" });
    expect(missing.isError).toBe(true);
    expect(missing.data).toMatch(/list_projects/);
  });

  it("approves, tags and highlights, then gives the page and embed code", async () => {
    const { t, key } = await setup();
    const client = await connect(t, key);
    const ana = (await tool(client, "list_testimonials", { project: "acme", search: "Ana" })).data.testimonials[0];
    const updated = await tool(client, "update_testimonial", { id: ana.id, status: "approved", tags: ["launch"], highlights: ["Signups went up"] });
    expect(updated.data).toMatchObject({ status: "approved", tags: ["launch"], highlights: ["Signups went up"] });

    const bad = await tool(client, "update_testimonial", { id: ana.id, highlights: ["words that aren't there"] });
    expect(bad.isError).toBe(true);
    expect(bad.data).toMatch(/Highlights must be words from the testimonial/);

    const one = await tool(client, "get_testimonial", { id: ana.id });
    expect(one.data.page).toBe(`${ORIGIN}/w/acme/t/${ana.id}`);
    expect(one.data.embedHtml).toContain(`data-laurels-testimonial="${ana.id}"`);
    expect(JSON.stringify(one.data)).not.toContain("ana@example.test");
    // And the public wall shows it now.
    expect(await (await t.req("/w/acme")).text()).toContain("Signups went up after we added the wall.");
  });

  it("adds a testimonial to the inbox once, marked as coming from an AI app", async () => {
    const { t, owner, p, key } = await setup();
    const client = await connect(t, key);
    const args = { project: "acme", authorName: "Lena Fischer", authorCompany: "Nordlicht", text: "The Framer embed just works.", rating: 5, tags: ["framer"] };
    const added = await tool(client, "add_testimonial", args);
    expect(added.data).toMatchObject({ added: true, status: "pending" });
    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie: owner })).json()) as { id: string; source: string; status: string; tags: string[] }[];
    expect(inbox.find((x) => x.id === added.data.id)).toMatchObject({ source: "mcp", status: "pending", tags: ["framer"] });

    const again = await tool(client, "add_testimonial", args);
    expect(again.isError).toBe(false);
    expect(again.data).toMatch(/nothing was added/);
  });

  it("gives the numbers", async () => {
    const { t, key } = await setup();
    const client = await connect(t, key);
    const numbers = await tool(client, "get_numbers", { project: "acme", days: 7 });
    expect(numbers.data.project).toBe("Acme");
    expect(numbers.data.days).toHaveLength(7);
    // The three answers sent through the form in setup.
    expect(numbers.data.totals).toMatchObject({ responses: 3 });
  });

  it("follows roles, and shows nothing of other people's projects", async () => {
    const { t, owner, p } = await setup();
    const invite = await t.req(`/api/projects/${p.id}/members`, { json: { email: "vi@example.test", role: "viewer" }, cookie: owner });
    const token = ((await invite.json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    const viewer = await t.signUp("vi@example.test");
    await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: viewer });
    const client = await connect(t, await apiKey(t, viewer));

    const list = await tool(client, "list_testimonials", { project: "acme" });
    expect(list.data.total).toBe(2);
    const denied = await tool(client, "update_testimonial", { id: list.data.testimonials[0].id, status: "approved" });
    expect(denied.isError).toBe(true);
    expect(denied.data).toMatch(/Viewers can't change this/);
    const add = await tool(client, "add_testimonial", { project: "acme", authorName: "X", text: "Nice" });
    expect(add.isError).toBe(true);

    const stranger = await t.signUp("stranger@example.test");
    const theirs = await connect(t, await apiKey(t, stranger));
    expect((await tool(theirs, "list_projects")).data).toEqual([]);
    expect((await tool(theirs, "get_testimonial", { id: list.data.testimonials[0].id })).isError).toBe(true);
  });
});
