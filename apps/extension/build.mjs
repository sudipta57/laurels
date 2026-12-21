// Builds the extension into dist/ (and dist-e2e/ for automated tests).
import { build, context } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
const e2e = args.has("--e2e");
const out = resolve(root, e2e ? "dist-e2e" : "dist");

rmSync(out, { recursive: true, force: true });
mkdirSync(resolve(out, "icons"), { recursive: true });
cpSync(resolve(root, "static"), out, { recursive: true });

// Automated tests can't click the permission prompt, so the test build is pre-allowed to reach localhost.
if (e2e) {
  const manifest = JSON.parse(readFileSync(resolve(out, "manifest.json"), "utf8"));
  manifest.host_permissions = ["http://localhost/*", "http://127.0.0.1/*"];
  writeFileSync(resolve(out, "manifest.json"), JSON.stringify(manifest, null, 2));
}

for (const size of [16, 48, 128]) writeFileSync(resolve(out, `icons/${size}.png`), icon(size));

const options = {
  entryPoints: ["background", "popup", "save"].map((n) => resolve(root, `src/${n}.ts`)),
  outdir: out,
  bundle: true,
  format: "iife",
  target: "chrome120",
  logLevel: "info",
};
if (args.has("--watch")) {
  await (await context(options)).watch();
} else {
  await build(options);
}

if (args.has("--zip")) {
  const version = JSON.parse(readFileSync(resolve(out, "manifest.json"), "utf8")).version;
  const zip = resolve(root, `laurels-extension-${version}.zip`);
  rmSync(zip, { force: true });
  execFileSync("zip", ["-qr", zip, "."], { cwd: out });
  console.log(`Packed ${zip}`);
}

/** A round navy badge with an ivory leaf and a coral dot, drawn pixel by pixel and saved as PNG. */
function icon(size) {
  const px = Buffer.alloc(size * size * 4);
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      if (Math.hypot(dx, dy) > c - 0.5) continue; // transparent outside the circle
      // Leaf: an ellipse tilted 45°, plus a thin stem.
      const u = (dx + dy) / Math.SQRT2;
      const v = (dx - dy) / Math.SQRT2;
      const leaf = (u / (size * 0.34)) ** 2 + (v / (size * 0.17)) ** 2 <= 1;
      const stem = Math.abs(v) < Math.max(0.6, size * 0.03) && u > size * 0.2 && u < size * 0.42;
      const dot = Math.hypot(dx - size * 0.2, dy + size * 0.2) < size * 0.09;
      const [r, g, b] = dot ? [0xff, 0x68, 0x45] : leaf || stem ? [0xf3, 0xee, 0xe8] : [0x1d, 0x2b, 0x4f];
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = 255;
    }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
