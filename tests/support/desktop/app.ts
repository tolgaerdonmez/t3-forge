/** Builds main.ts with T3 Code's files, and fetches the Electron that its app uses. */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CACHE, Failed, run } from "../../../cli/run.ts";

export interface DesktopApp { readonly electron: string; readonly main: string; readonly preload: string }

/** null on Linux outside of CI: the window has to show there, and dozens of them would get in somebody's way. */
export async function desktopApp(checkout: string): Promise<DesktopApp | null> {
  if (process.platform === "linux" && !(process.env.CI && process.env.DISPLAY)) return null;
  const packages = path.join(checkout, "node_modules/.pnpm"), found = fs.readdirSync(packages).find((name) => /^electron@\d/.test(name));
  if (!found) throw new Failed("T3 Code's checkout has no Electron any more. See tests/support/desktop/app.ts");
  const out = path.join(CACHE, "test/desktop", path.basename(checkout)), electron = path.join(packages, found, "node_modules/electron");
  if (!fs.existsSync(path.join(electron, "path.txt"))) await run(process.execPath, ["install.js"], { cwd: electron, env: { electron_config_cache: path.join(CACHE, "electron") } });
  const web = path.join(checkout, "apps/web/package.json"), { build } = (await import(pathToFileURL(createRequire(web).resolve("vite")).href)) as { build: (config: object) => Promise<unknown> };
  // T3 Code's desktop folder isn't installed. The page and the server have everything these files need.
  const resolver = {
    name: "check-desktop", enforce: "pre",
    async resolveId(this: any, source: string, importer?: string) {
      if (source.startsWith("t3-desktop/")) return path.join(checkout, "apps/desktop/src", source.slice(11));
      if (source === "@clerk/electron/preload") return "\0clerk";
      if (importer?.endsWith("/DesktopCustomFrontend.ts") && /\/(DesktopAppSettings|DesktopWindow|ElectronDialog)\.ts$/.test(source)) return path.join(import.meta.dirname, "stand-ins.ts");
      if (source === "electron" || source.startsWith("node:") || /^[./\0]/.test(source) || !importer || importer.includes("node_modules")) return null;
      for (const from of ["apps/web/src", "apps/server/src", "node_modules/.pnpm/node_modules"]) { const found = await this.resolve(source, path.join(checkout, from, "index.ts"), { skipSelf: true }); if (found) return found; }
      return null;
    },
    load: (id: string) => (id === "\0clerk" ? "export const exposeClerkBridge = () => {};" : null),
  };
  for (const [name, entry] of [["main", path.join(import.meta.dirname, "main.ts")], ["preload", path.join(checkout, "apps/desktop/src/preload.ts")]] as const)
    await build({ configFile: false, root: checkout, logLevel: "warn", plugins: [resolver], define: { __T3CODE_BUILD_CONNECT_CONFIG__: "null" }, ssr: { noExternal: true }, build: { ssr: entry, outDir: out, emptyOutDir: false, minify: false, rolldownOptions: { external: ["electron", /^node:/], output: { format: "cjs", entryFileNames: `${name}.cjs`, codeSplitting: false } } } });
  return { electron: path.join(electron, "dist", fs.readFileSync(path.join(electron, "path.txt"), "utf8")), main: path.join(out, "main.cjs"), preload: path.join(out, "preload.cjs") };
}
