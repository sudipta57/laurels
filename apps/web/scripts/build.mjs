// Bundles the Node server and gathers everything it serves into dist/.
import { build } from "esbuild";
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildLanding } from "./build-landing.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
rmSync(dist, { recursive: true, force: true });

await build({
  entryPoints: [resolve(root, "src/node.ts")],
  outfile: resolve(dist, "server.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  jsx: "automatic",
  jsxImportSource: "hono/jsx",
  external: ["better-sqlite3"],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});

await buildLanding();
const copies = [
  ["../../packages/db/migrations", "migrations"],
  ["../dashboard/dist", "public/app"],
  ["../../packages/widget/dist/widget.js", "public/widget.js"],
  ["public/assets", "public/assets"],
];
for (const [from, to] of copies) {
  const src = resolve(root, from);
  if (!existsSync(src)) throw new Error(`Missing ${src}. Build it first (pnpm build from the repo root).`);
  cpSync(src, resolve(dist, to), { recursive: true });
}
console.log("Built apps/web/dist");
