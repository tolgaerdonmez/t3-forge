/**
 * Do the mods others published still work with this version? Opens each one's pages as `check` does. Their server parts stay
 * off: those would be strangers' programs. One with full access only has its names looked up, in T3 Code's newest nightly,
 * so its author hears of a change before the release. Ours in mods/ are checked with every change already.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fetchMod } from "../../cli/fetch-mod.ts";
import { fullManifest } from "../../cli/full.ts";
import { checkMod } from "../../cli/mod-check.ts";
import { ROOT } from "../../cli/run.ts";
import { resolve, type Upstream } from "../../cli/upstream.ts";
import { Home } from "../../hub/home.ts";

export interface PublicMod { readonly address: string; readonly folder?: string }
/** What is wrong, by address. */
export async function checkPublic(mods: readonly PublicMod[], root = fs.mkdtempSync(path.join(os.tmpdir(), "public-mods-"))): Promise<ReadonlyMap<string, readonly string[]>> {
  const home = new Home(root).make(), wrong = new Map<string, readonly string[]>();
  let nightly: Upstream | undefined;
  for (const { address, folder } of mods) {
    const name = [address, folder].filter(Boolean).join(", ");
    try {
      const found = await fetchMod(address, folder, home);
      try {
        // Its folder's name is its own; a repository's top is a folder of ours.
        const mod = path.join(root, "checked", found.id.toLowerCase());
        fs.cpSync(found.folder, mod, { recursive: true, verbatimSymlinks: true });
        const { problems } = await checkMod(mod, path.join(root, "pictures"), { withoutServer: true, ...(fullManifest(mod) ? { t3: (nightly ??= await resolve("nightly")) } : {}) });
        if (problems.length > 0) wrong.set(name, problems);
      } finally { found.clear(); }
    } catch (error) { wrong.set(name, [error instanceof Error ? error.message : String(error)]); }
  }
  fs.rmSync(root, { recursive: true, force: true });
  return wrong;
}

if (import.meta.main) {
  const mods = JSON.parse(fs.readFileSync(path.join(ROOT, "public-mods.json"), "utf8")) as PublicMod[], wrong = await checkPublic(mods);
  for (const [name, problems] of wrong) console.log(`${name}\n${problems.map((problem) => `  ${problem}`).join("\n")}\n`);
  console.log(`${mods.length - wrong.size} of ${mods.length} work`);
  if (wrong.size > 0) process.exitCode = 1;
}
