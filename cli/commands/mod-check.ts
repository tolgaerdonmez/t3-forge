import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { checkMod } from "../mod-check.ts";
import { answer, CACHE, Failed, modsOf, ROOT, say } from "../run.ts";

/** A folder, or the name of a mod of the user's own. */
function modFolder(name: string): string {
  const isMod = (folder: string) => fs.existsSync(path.join(folder, "mod.json"));
  if (isMod(name)) return path.resolve(name);
  const home = new Home(), found = [home.own, ...home.config().folders, home.installed].map((root) => path.join(root, name)).find(isMod);
  if (!found) throw new Failed(`There is no mod.json in ${path.resolve(name)}, and no mod "${name}" in ${home.own}`, `Name a folder, or one of: ${[home.own, home.installed].flatMap(modsOf).map((one) => path.basename(one)).join(", ") || "none yet"}`);
  return found;
}

export default async function check([name]: string[]) {
  if (name === undefined) throw new Failed("check <mod>: its name or folder");
  const folder = modFolder(name), pictures = path.join(CACHE, "check", path.basename(folder));
  fs.rmSync(pictures, { recursive: true, force: true });
  const checked = await checkMod(folder, pictures, (right) => say(`note  it ${right}`));
  for (const note of checked.notes) say(`note  ${note}`);
  if (checked.pictures.length > 0) say(`look  ${checked.pictures.length} pictures in ${pictures}\n      ${checked.pictures.map((file) => path.basename(file)).join("  ")}`);
  for (const warning of checked.warnings) say(`warn  ${warning}`);
  if (checked.warnings.length > 0) say(`      ${path.join(ROOT, "docs/design.md")} says how T3 Code does it`);
  for (const problem of checked.problems) say(`FAIL  ${problem}`);
  const isGood = checked.problems.length === 0;
  answer({ ok: isGood, problems: checked.problems, notes: checked.notes, pictures: checked.pictures, next: { who: "agent", what: isGood ? "Look at every picture yourself. Then show the user the mod in T3 Code's sidebar" : "Repair these and run it again" } });
  if (checked.problems.length > 0) throw new Failed(`${path.basename(folder)}: ${checked.problems.length === 1 ? "1 problem" : `${checked.problems.length} problems`}`);
  say(`ok    ${path.basename(folder)}`);
}
