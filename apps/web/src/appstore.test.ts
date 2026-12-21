import { describe, expect, it } from "vitest";
import { appStoreToken, AppStoreError, parseAppId, reviewToRow } from "./appstore.ts";
import { makeTestApp } from "./test/harness.ts";

/** A throwaway P-256 key pair, the private half as a .p8-style PEM. */
async function keyPair() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const b64 = Buffer.from(der).toString("base64").replace(/(.{64})/g, "$1\n");
  return { pem: `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----`, publicKey: pair.publicKey };
}

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;

async function verifies(token: string, publicKey: CryptoKey) {
  const [h, p, s] = token.split(".");
  return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, Buffer.from(s!, "base64url"), new TextEncoder().encode(`${h}.${p}`));
}

describe("App Store reviews", () => {
  it("finds the app's ID in a link or on its own", () => {
    expect(parseAppId("https://apps.apple.com/us/app/notes-pro/id1234567890")).toBe("1234567890");
    expect(parseAppId("https://apps.apple.com/app/id1234567890?l=fr")).toBe("1234567890");
    expect(parseAppId(" 1234567890 ")).toBe("1234567890");
    expect(parseAppId("https://evil.example/id1234567890")).toBeNull();
    expect(parseAppId("notes pro")).toBeNull();
  });

  it("signs a short-lived ES256 token the way Apple asks, for team and individual keys", async () => {
    const { pem, publicKey } = await keyPair();
    const now = Date.UTC(2026, 11, 22);
    const team = await appStoreToken({ issuerId: "57246542-96fe-1a63-e053-0824d011072a", keyId: "2X9R4HXF34", privateKey: pem }, now);
    expect(decode(team.split(".")[0]!)).toEqual({ alg: "ES256", kid: "2X9R4HXF34", typ: "JWT" });
    expect(decode(team.split(".")[1]!)).toEqual({ iss: "57246542-96fe-1a63-e053-0824d011072a", iat: now / 1000, exp: now / 1000 + 900, aud: "appstoreconnect-v1" });
    expect(await verifies(team, publicKey)).toBe(true);
    const individual = await appStoreToken({ keyId: "2X9R4HXF34", privateKey: pem }, now);
    expect(decode(individual.split(".")[1]!)).toMatchObject({ sub: "user", aud: "appstoreconnect-v1" });
  });

  it("says plainly when the key isn't a .p8 key", async () => {
    await expect(appStoreToken({ keyId: "2X9R4HXF34", privateKey: "hello" })).rejects.toBeInstanceOf(AppStoreError);
  });

  it("joins the title and the words like the App Store shows them", () => {
    const base = { id: "1", rating: 5, reviewerNickname: "anna_k", createdDate: "2026-11-15T08:10:34-08:00", territory: "USA" };
    expect(reviewToRow({ ...base, title: "Love it", body: "Syncs instantly." }, "123")).toMatchObject({
      authorName: "anna_k",
      text: "Love it. Syncs instantly.",
      rating: 5,
      createdAt: "2026-11-15T16:10:34.000Z",
      sourceUrl: "https://apps.apple.com/app/id123",
    });
    expect(reviewToRow({ ...base, title: "Wow!", body: "Fast." }, "123")!.text).toBe("Wow! Fast.");
    expect(reviewToRow({ ...base, title: null, body: "Fast." }, "123")!.text).toBe("Fast.");
    expect(reviewToRow({ ...base, title: "", body: "" }, "123")).toBeNull();
  });
});

describe("importing App Store reviews", () => {
  async function setup(answer: (url: string, init?: RequestInit) => Response) {
    const calls: { url: string; auth: string | null }[] = [];
    const importFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
      return answer(url, init);
    }) as typeof fetch;
    const t = makeTestApp({}, { importFetch });
    const cookie = await t.signUp();
    const p = await t.createProject(cookie);
    const { pem } = await keyPair();
    const body = { app: "https://apps.apple.com/us/app/notes/id1234567890", issuerId: "57246542-96fe-1a63-e053-0824d011072a", keyId: "2X9R4HXF34", privateKey: pem, status: "pending" };
    const run = (over: Record<string, unknown> = {}, as = cookie) => t.req(`/api/projects/${p.id}/import/appstore`, { json: { ...body, ...over }, cookie: as });
    return { t, p, cookie, calls, run };
  }

  const review = (id: string, rating: number, title: string, text: string, who: string) => ({
    type: "customerReviews",
    id,
    attributes: { rating, title, body: text, reviewerNickname: who, createdDate: "2026-12-01T10:00:00-08:00", territory: "USA" },
  });
  const API = "https://api.appstoreconnect.apple.com/v1";
  const pages = (url: string) =>
    url.includes("cursor=")
      ? Response.json({ data: [review("3", 2, "Meh", "Crashes sometimes.", "sam")], links: { self: url } })
      : Response.json({
          data: [review("1", 5, "Love it", "Syncs instantly.", "anna_k"), review("2", 4, "Solid", "Does what it says.", "ben")],
          links: { self: url, next: `${API}/apps/1234567890/customerReviews?cursor=abc&limit=200` },
        });

  it("brings in the reviews at or above the lowest rating, newest first, across pages", async () => {
    const { t, p, cookie, calls, run } = await setup(pages);
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ imported: 2, duplicates: 0, found: 3, skipped: 1 });
    expect(calls[0]!.url).toBe(`${API}/apps/1234567890/customerReviews?sort=-createdDate&limit=200`);
    expect(calls[0]!.auth).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(calls).toHaveLength(2);

    const inbox = (await (await t.req(`/api/projects/${p.id}/testimonials`, { cookie })).json()) as { authorName: string; text: string; source: string; status: string; rating: number }[];
    expect(inbox.map((x) => x.authorName).sort()).toEqual(["anna_k", "ben"]);
    expect(inbox.find((x) => x.authorName === "anna_k")).toMatchObject({ text: "Love it. Syncs instantly.", source: "appstore", status: "pending", rating: 5 });

    // A second import adds nothing new.
    expect(await (await run()).json()).toMatchObject({ imported: 0, duplicates: 2 });
  });

  it("explains Apple's refusals and never follows links away from Apple", async () => {
    const refused = await setup(() => new Response("{}", { status: 401 }));
    const res = await refused.run();
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/didn't accept that key/);

    const sneaky = await setup((url) =>
      url.includes("evil") ? Response.json({ data: [review("9", 5, "x", "y", "z")] }) : Response.json({ data: [review("1", 5, "Love it", "Great.", "anna_k")], links: { next: "https://evil.example/steal" } }),
    );
    expect(await (await sneaky.run()).json()).toMatchObject({ imported: 1 });
    expect(sneaky.calls.some((c) => c.url.includes("evil"))).toBe(false);
  });

  it("needs a valid app link, and the editor role", async () => {
    const { t, p, cookie, run } = await setup(pages);
    expect((await run({ app: "my app" })).status).toBe(400);
    const invite = await t.req(`/api/projects/${p.id}/members`, { json: { email: "vi@example.test", role: "viewer" }, cookie });
    const token = ((await invite.json()) as { inviteUrl: string }).inviteUrl.split("/").pop()!;
    const viewer = await t.signUp("vi@example.test");
    await t.req(`/api/invites/${token}/accept`, { method: "POST", cookie: viewer });
    expect((await run({}, viewer)).status).toBe(403);
  });
});
