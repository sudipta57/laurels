// End-to-end test: loads the built extension into real Chrome and saves testimonials
// through it against a running Laurels server (default http://localhost:3000).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const extPath = resolve(dirname(fileURLToPath(import.meta.url)), "../dist-e2e");

let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) failures++;
};

// 1. A fresh account, project and API key on the server.
const email = `e2e-${Date.now()}@example.test`;
const signUp = await fetch(`${BASE}/api/auth/sign-up/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: BASE },
  body: JSON.stringify({ name: "E2E", email, password: "e2e-password-123" }),
});
const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const authed = (path, body) =>
  fetch(`${BASE}/api${path}`, {
    method: body ? "POST" : "GET",
    headers: { Cookie: cookie, Origin: BASE, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).then((r) => r.json());
const project = await authed("/projects", { name: "E2E Project", slug: `e2e-${Date.now().toString(36)}` });
const { token } = await authed("/keys", { name: "E2E extension" });
check("server setup", Boolean(project.id && token));

// 2. Chrome with the extension loaded (temporary profile).
const profile = mkdtempSync(join(tmpdir(), "laurels-e2e-"));
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  pipe: true,
  enableExtensions: [extPath],
  userDataDir: profile,
});
try {
  const worker = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"), { timeout: 15000 });
  const extId = new URL(worker.url()).host;
  check("extension loaded", Boolean(extId), extId);

  // 3a. Chrome closes the popup while it asks for access. The popup keeps the address and key first,
  // and they're used when it opens again (or by the background, once access is granted).
  const reopen = async (connecting) => {
    const before = await browser.newPage();
    await before.goto(`chrome-extension://${extId}/popup.html`);
    await before.evaluate((c) => chrome.storage.session.set({ connecting: c }), connecting);
    await before.close();
    const after = await browser.newPage();
    await after.goto(`chrome-extension://${extId}/popup.html`);
    return after;
  };
  let reopened = await reopen({ baseUrl: BASE, apiKey: "lw_not_a_real_key" });
  await reopened.waitForSelector("#message:not([hidden])", { timeout: 10000 });
  const badKey = await reopened.$eval("#message", (el) => el.textContent);
  check("a bad key kept through the prompt says so", badKey.includes("didn't work"), badKey);
  const shownAddress = await reopened.$eval("#baseUrl", (el) => el.value);
  check("the address tried stays in the box", shownAddress === BASE, shownAddress);
  await reopened.close();
  reopened = await reopen({ baseUrl: BASE, apiKey: token });
  await reopened.waitForSelector("#connected:not([hidden])", { timeout: 10000 });
  check("connects after the prompt closed the popup", (await reopened.$eval("#who", (el) => el.textContent)).includes(email));
  await reopened.click("#disconnect");
  await reopened.waitForSelector("#connect:not([hidden])");
  await reopened.close();

  // 3b. Connect from the popup.
  const popup = await browser.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.waitForSelector("#connect:not([hidden])");
  await popup.$eval("#baseUrl", (el) => (el.value = ""));
  await popup.type("#baseUrl", BASE);
  await popup.type("#apiKey", token);
  await popup.click("#connectForm button[type=submit]");
  await popup.waitForSelector("#connected:not([hidden])", { timeout: 10000 });
  const who = await popup.$eval("#who", (el) => el.textContent);
  check("popup connects with the API key", who.includes(email), who);
  const options = await popup.$$eval("#project option", (els) => els.map((e) => e.textContent));
  check("popup lists projects", options.includes("E2E Project"));

  // 4. Save a selection (what the right-click menu stores), as if from LinkedIn.
  const saveFrom = async (pending) => {
    await popup.evaluate((p) => chrome.storage.session.set({ pending: p }), pending);
    const page = await browser.newPage();
    await page.goto(`chrome-extension://${extId}/save.html`);
    await page.waitForSelector("#project option");
    return page;
  };

  let page = await saveFrom({
    text: "Laurels replaced our paid testimonial tool in an afternoon.",
    url: "https://www.linkedin.com/posts/samlee_activity-1",
    title: "Sam Lee on LinkedIn: Laurels replaced our paid…",
  });
  check("author guessed from the tab title", (await page.$eval("#authorName", (el) => el.value)) === "Sam Lee");
  await page.click("#save");
  await page.waitForFunction(() => document.querySelector("#message")?.textContent?.includes("Saved"), { timeout: 10000 });
  check("saves a selection", true);

  // 5. Save an X post with no selection: the server reads it.
  page = await saveFrom({ text: "", url: "https://x.com/jack/status/20", title: 'jack on X: "just setting up my twttr" / X' });
  check("X post uses automatic reading", await page.$eval("#manual", (el) => el.hidden));
  page.on("console", (m) => console.log("  [save page]", m.text()));
  page.on("requestfailed", (r) => console.log("  [request failed]", r.url(), r.failure()?.errorText));
  await page.click("#save");
  await page.waitForFunction(() => /Saved|couldn't/.test(document.querySelector("#message")?.textContent ?? ""), { timeout: 15000 });
  const xMessage = await page.$eval("#message", (el) => el.textContent);
  check("saves an X post", xMessage.includes("Saved"), xMessage);

  // 6. Both arrived, marked as from the extension.
  const inbox = await authed(`/projects/${project.id}/testimonials`);
  check("inbox has both, from the extension", inbox.length === 2 && inbox.every((t) => t.source === "extension"), inbox.map((t) => `${t.authorName}: ${t.text.slice(0, 30)}`).join(" | "));
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
