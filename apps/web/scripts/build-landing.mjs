// Bundles the landing page's script (three.js wreath, scroll effects, waitlist forms) into
// public/assets/landing/. Run by build.mjs and build-worker.mjs, and before `pnpm dev`.
import { build } from "esbuild";
import { rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function buildLanding() {
  rmSync(resolve(root, "public/assets/landing"), { recursive: true, force: true });
  await build({
    entryPoints: [resolve(root, "src/landing/home.ts")],
    outdir: resolve(root, "public/assets/landing"),
    entryNames: "[name]",
    chunkNames: "[name]-[hash]",
    bundle: true,
    splitting: true,
    minify: true,
    format: "esm",
    target: "es2022",
    legalComments: "eof",
    logLevel: "info",
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildLanding();
