import { describe, expect, it } from "vitest";
import { makeTestApp } from "../test/harness.ts";

const OPERATOR = { OPERATOR_NAME: "Ana Lima", CONTACT_EMAIL: "hello@laurels.test", HOSTING_COMPANY: "Example Hosting" };
const html = { Accept: "text/html" };

describe("privacy and terms", () => {
  it("are there, and linked, once the server says who runs it", async () => {
    const t = makeTestApp(OPERATOR);
    for (const path of ["/privacy", "/terms"]) {
      const res = await t.req(path);
      expect(res.status).toBe(200);
      const page = await res.text();
      expect(page).toContain("run by Ana Lima");
      expect(page).toContain("mailto:hello@laurels.test");
    }
    expect(await (await t.req("/privacy")).text()).toContain("Example Hosting");
    const home = await (await t.req("/")).text();
    expect(home).toContain('href="/privacy"');
    expect(home).toContain('href="/terms"');
    expect(await (await t.req("/api/config")).json()).toMatchObject({ legal: true });
  });

  it("stay off otherwise, so nobody publishes promises they haven't read", async () => {
    const unset: Record<string, string>[] = [{}, { OPERATOR_NAME: "Ana Lima" }, { CONTACT_EMAIL: "hello@laurels.test" }];
    for (const env of unset) {
      const t = makeTestApp(env);
      expect((await t.req("/privacy")).status).toBe(404);
      expect((await t.req("/terms")).status).toBe(404);
      expect(await (await t.req("/")).text()).not.toContain('href="/privacy"');
      expect(await (await t.req("/api/config")).json()).toMatchObject({ legal: false });
    }
  });

  it("name only the services the server really uses", async () => {
    expect(await (await makeTestApp(OPERATOR).req("/privacy")).text()).not.toContain("Resend");
    const withEmail = makeTestApp({ ...OPERATOR, EMAIL_PROVIDER: "resend", EMAIL_FROM: "a@laurels.test", RESEND_API_KEY: "re_test" });
    expect(await (await withEmail.req("/privacy")).text()).toContain("Resend delivers");
  });
});

describe("search engines and shared links", () => {
  it("get robots.txt and a sitemap with the server's own pages only", async () => {
    const t = makeTestApp(OPERATOR);
    const robots = await (await t.req("/robots.txt")).text();
    expect(robots).toContain("Disallow: /app/");
    expect(robots).toContain("Sitemap: http://localhost:3000/sitemap.xml");
    const map = await t.req("/sitemap.xml");
    expect(map.headers.get("content-type")).toContain("xml");
    expect([...(await map.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual(["http://localhost:3000/", "http://localhost:3000/privacy", "http://localhost:3000/terms"]);
  });

  it("show a picture when the home page is shared", async () => {
    const home = await (await makeTestApp().req("/")).text();
    expect(home).toContain('property="og:image" content="http://localhost:3000/assets/landing/share.png"');
    expect(home).toContain('name="twitter:card" content="summary_large_image"');
    expect(home).toContain('rel="canonical" href="http://localhost:3000/"');
  });
});

describe("an address that doesn't exist", () => {
  it("gets a page for people and JSON for programs", async () => {
    const t = makeTestApp();
    const page = await t.req("/nope", { headers: html });
    expect(page.status).toBe(404);
    expect(await page.text()).toContain("Go to the home page");
    const api = await t.req("/nope.json");
    expect(api.status).toBe(404);
    expect(await api.json()).toEqual({ error: "Not found" });
  });
});
