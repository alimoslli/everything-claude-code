/** dist/worker/index.js is the server; dist/client is everything a phone loads. */
import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(app, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const result = await Bun.build({
  entrypoints: [resolve(app, "src/worker.ts")],
  outdir: resolve(dist, "worker"),
  naming: "index.js",
  target: "browser",
  format: "esm",
  external: ["cloudflare:workers"],
  minify: false,
  sourcemap: "none",
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("worker bundle failed");
}
await cp(resolve(app, "public"), resolve(dist, "client"), { recursive: true });
// One-phone games run the same rules in the browser.
for (const f of ["engine.js", "scenes.js"]) await cp(resolve(app, "src", f), resolve(dist, "client", f));
console.log("built dist/worker/index.js + dist/client/");
