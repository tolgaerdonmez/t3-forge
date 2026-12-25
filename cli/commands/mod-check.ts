import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { NAME } from "../../shared/brand.ts";
import { NEEDS_NEWER } from "../../shared/manifest.ts";
import { pageInfo } from "../install-page.ts";
import { checkMod } from "../mod-check.ts";
import { pinned } from "../upstream.ts";
import { answer, CACHE, Failed, modsOf, ROOT, say } from "../run.ts";

/** A folder, or the name of a mod of the user's own. */
function modFolder(name: string, home: Home): string {
  const isMod = (folder: string) => fs.existsSync(path.join(folder, "mod.json"));
  if (isMod(name)) return path.resolve(name);
  const found = [home.own, ...home.config().folders, home.installed].map((root) => path.join(root, name)).find(isMod);
  if (!found) throw new Failed(`There is no mod.json in ${path.resolve(name)}, and no mod "${name}" in ${home.own}`, `Name a folder, or one of: ${modsOf(home.own).map((one) => path.basename(one)).join(", ") || "none yet"}`);
  return found;
}

/** Whatever way leads there. Native: macOS takes a name in other letters for the same. */
const isIn = (root: string, folder: string) => fs.existsSync(root) && !path.relative(fs.realpathSync.native(root), fs.realpathSync.native(folder)).startsWith("..");

export default async function check([name]: string[]) {
  if (name === undefined) throw new Failed("check <mod>: its name or folder");
  const home = new Home(), folder = modFolder(name, home), pictures = path.join(CACHE, "check", path.basename(folder));
  // It starts what lies there now, outside of what the user said yes to. No word changes that: an agent could say it, too.
  if (isIn(home.installed, folder) || isIn(home.incoming, folder)) throw new Failed(`"${path.basename(folder)}" is somebody else's mod, and \`check\` would start its files`, "Nothing of it was started. If something is wrong with it: node cli/main.ts status. Read its files, and tell the user");
  fs.rmSync(pictures, { recursive: true, force: true });
  const checked = await checkMod(folder, pictures, { before: (right) => say(`note  it ${right}`), t3: { ...pinned(), ...pageInfo(home) } });
  for (const note of checked.notes) say(`note  ${note}`);
  if (checked.pictures.length > 0) say(`look  ${checked.pictures.length} pictures in ${pictures}\n      ${checked.pictures.map((file) => path.basename(file)).join("  ")}`);
  for (const warning of checked.warnings) say(`warn  ${warning}`);
  if (checked.warnings.length > 0) say(`      ${path.join(ROOT, "docs/design.md")} says how T3 Code does it`);
  for (const problem of checked.problems) say(`FAIL  ${problem}`);
  const isGood = checked.problems.length === 0, needsNewer = checked.problems.some((problem) => NEEDS_NEWER.test(problem));
  answer({ ok: isGood, problems: checked.problems, notes: checked.notes, pictures: checked.pictures, next: needsNewer ? { who: "user", what: `This mod needs a newer ${NAME} than this computer runs. Tell the user; ask, then run node cli/main.ts upgrade`, command: "node cli/main.ts upgrade" } : { who: "agent", what: isGood ? "Look at every picture yourself. Then show the user the mod in T3 Code's sidebar" : "Repair these and run it again" } });
  if (checked.problems.length > 0) throw new Failed(`${path.basename(folder)}: ${checked.problems.length === 1 ? "1 problem" : `${checked.problems.length} problems`}`, needsNewer ? "Ask the user whether to bring the newest version of this project: node cli/main.ts upgrade" : undefined);
  say(`ok    ${path.basename(folder)}`);
}
