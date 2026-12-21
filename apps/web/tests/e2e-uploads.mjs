// End-to-end test for photo + video uploads: real Chrome with a fake camera,
// a running Laurels server with S3 storage (see docker-compose.dev.yml), and checks the stored files.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const PHOTO = resolve(dirname(fileURLToPath(import.meta.url)), "../../extension/dist/icons/128.png");

let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) failures++;
};

const signUp = await fetch(`${BASE}/api/auth/sign-up/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: BASE },
  body: JSON.stringify({ name: "E2E", email: `e2e-up-${Date.now()}@example.test`, password: "e2e-password-123" }),
});
const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const api = (path, body) =>
  fetch(`${BASE}/api${path}`, {
    method: body ? (body.method ?? "POST") : "GET",
    headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body.json ?? body) : undefined,
  }).then((r) => r.json());
const project = await api("/projects", { name: "Upload Test", slug: `up-${Date.now().toString(36)}` });

const profile = mkdtempSync(join(tmpdir(), "laurels-e2e-up-"));
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  userDataDir: profile,
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  [page error]", e.message));
  page.on("dialog", async (d) => {
    console.log("  [dialog]", d.message());
    await d.dismiss();
  });
  page.on("requestfailed", (r) => console.log("  [request failed]", r.method(), r.url().slice(0, 90), r.failure()?.errorText));
  page.on("response", (r) => r.status() >= 400 && console.log("  [http]", r.status(), r.request().method(), r.url().slice(0, 90)));
  await page.goto(`${BASE}/c/${project.slug}`);
  check("starts on the rating step", await page.$eval(".step.current", (el) => el.dataset.step === "rating"));
  await page.click('label[for="r5"]');
  await page.waitForSelector('.step.current[data-step="story"]');
  check("rating moves on to the story step", true);
  await page.click('[data-mode="video"]');
  check("recorder shown", await page.$eval("#recorder", (el) => !el.hidden));

  await page.click("#rec-start");
  await page.waitForSelector("#rec-stop:not([hidden])");
  await new Promise((r) => setTimeout(r, 3000));
  await page.click("#rec-stop");
  await page.waitForFunction(() => document.querySelector("#rec-status")?.textContent?.includes("Video ready"), { timeout: 10000 });
  check("records a video", true);

  await page.type("#text", "Recorded right in the browser. So easy!");
  await page.click(".step.current [data-next]");
  await page.waitForSelector('.step.current[data-step="about"]');
  const [fileInput] = await Promise.all([page.$("#photo")]);
  await fileInput.uploadFile(PHOTO);
  await page.waitForFunction(() => document.querySelector("#photo-status")?.textContent?.includes("Photo ready"), { timeout: 10000 });
  check("prepares a photo", true);

  await page.type("#authorName", "Video Vera");
  await page.click('input[name="consent"]');
  await Promise.all([page.waitForNavigation({ timeout: 30000 }), page.click("#send")]);
  check("submits and lands on thanks page", page.url().endsWith("/thanks"), page.url());

  const [item] = await api(`/projects/${project.id}/testimonials`);
  check("testimonial has a stored video", item?.videoUrl?.startsWith("http://localhost:9000/laurels/"), item?.videoUrl);
  check("testimonial has a stored photo", item?.authorAvatarUrl?.endsWith(".jpg"), item?.authorAvatarUrl);

  const video = await fetch(item.videoUrl, { method: "HEAD" });
  check("video is publicly readable", video.ok, `${video.status} ${video.headers.get("content-type")} ${video.headers.get("content-length")} bytes`);
  const photo = await fetch(item.authorAvatarUrl, { method: "HEAD" });
  check("photo is a small JPEG", photo.ok && photo.headers.get("content-type") === "image/jpeg" && Number(photo.headers.get("content-length")) < 50_000, `${photo.headers.get("content-length")} bytes`);

  await api(`/testimonials/${item.id}`, { method: "PATCH", json: { status: "approved" } });
  await page.goto(`${BASE}/w/${project.slug}`);
  const playable = await page.$eval(".lw-video video", (v) => new Promise((res) => {
    if (v.readyState >= 1) return res(v.duration);
    v.addEventListener("loadedmetadata", () => res(v.duration), { once: true });
    v.addEventListener("error", () => res(-1), { once: true });
    setTimeout(() => res(-2), 10000);
  }));
  check("wall plays the video", playable !== -1 && playable !== -2, `duration ${playable}`);
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
