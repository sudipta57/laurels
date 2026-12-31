// Gathers the static files Workers Assets serves into dist-worker/public.
import { cpSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildLanding } from "./build-landing.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "dist-worker/public");
rmSync(resolve(root, "dist-worker"), { recursive: true, force: true });
await buildLanding();
for (const [from, to] of [
  ["../dashboard/dist", "app"],
  ["../../packages/widget/dist/widget.js", "widget.js"],
  ["public/assets", "assets"],
]) {
  const src = resolve(root, from);
  if (!existsSync(src)) throw new Error(`Missing ${src}. Run pnpm build from the repo root first.`);
  cpSync(src, resolve(out, to), { recursive: true });
}
// Embedded widgets load the Laurels fonts from other sites, which browsers allow only with CORS.
// The dashboard's files have names that change with their content, so browsers can keep them for good.
writeFileSync(
  resolve(out, "_headers"),
  "/assets/fonts/*\n  Access-Control-Allow-Origin: *\n/app/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n",
);
console.log("Built apps/web/dist-worker/public");
