import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { checkPlugin } from "../plugin-check.ts";
import { CACHE, Failed } from "../run.ts";

/** A folder, or the name of a plugin of the user's own. */
function pluginFolder(name: string): string {
  const isPlugin = (folder: string) => fs.existsSync(path.join(folder, "plugin.json"));
  if (isPlugin(name)) return path.resolve(name);
  const home = new Home(), found = [home.own, ...home.config().folders, home.installed].map((root) => path.join(root, name)).find(isPlugin);
  if (!found) throw new Failed(`There is no plugin.json in ${path.resolve(name)}, and no plugin "${name}" in ${home.own}`);
  return found;
}

export default async function check([name]: string[]) {
  if (name === undefined) throw new Failed("check <plugin>: its name or folder");
  const folder = pluginFolder(name), pictures = path.join(CACHE, "check", path.basename(folder));
  fs.rmSync(pictures, { recursive: true, force: true });
  const checked = await checkPlugin(folder, pictures);
  for (const note of checked.notes) console.log(`note  ${note}`);
  if (checked.pictures.length > 0) console.log(`look  ${checked.pictures.length} pictures in ${pictures}\n      ${checked.pictures.map((file) => path.basename(file)).join("  ")}`);
  for (const problem of checked.problems) console.log(`FAIL  ${problem}`);
  if (checked.problems.length > 0) throw new Failed(`${path.basename(folder)}: ${checked.problems.length === 1 ? "1 problem" : `${checked.problems.length} problems`}`);
  console.log(`ok    ${path.basename(folder)}`);
}
