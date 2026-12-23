/** Draws T3 Code's own components without its app: their markup, for a page that has T3 Code's styles. */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CACHE, run } from "../../../cli/run.ts";

export async function theirParts(checkout: string): Promise<Record<string, string>> {
  const web = path.join(checkout, "apps/web"), out = path.join(CACHE, `theirs-${path.basename(checkout)}-${process.pid}.mjs`), store = path.join(checkout, "node_modules/.pnpm");
  const bundler = fs.readdirSync(store).filter((name) => name.startsWith("esbuild@")).sort().at(-1);
  if (!bundler) throw new Error("T3 Code no longer brings esbuild along");
  const { build } = await import(pathToFileURL(path.join(store, bundler, "node_modules/esbuild/lib/main.js")).href);
  await build({
    entryPoints: [path.join(import.meta.dirname, "theirs.tsx")], outfile: out, bundle: true, platform: "node", format: "esm", jsx: "automatic", logLevel: "silent",
    alias: { "~": path.join(web, "src") }, nodePaths: [path.join(web, "node_modules")], define: { "import.meta.env": "{}" },
    loader: { ".css": "empty", ".svg": "text", ".png": "text", ".woff2": "text", ".mp3": "text", ".wasm": "text" },
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
    // Addresses and workers that only Vite knows. No part draws one.
    plugins: [{ name: "vite's own", setup(build: any) {
      build.onResolve({ filter: /\?|^virtual:/ }, ({ path }: { path: string }) => ({ path, namespace: "nothing" }));
      build.onLoad({ filter: /.*/, namespace: "nothing" }, () => ({ contents: "export default ''" }));
    } }],
  });
  try { return JSON.parse((await run(process.execPath, [out, checkout])).output.split("\n").find((line) => line.startsWith("{"))!) as Record<string, string>; } finally { fs.rmSync(out, { force: true }); }
}
