import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { isPluginId } from "../../shared/manifest.ts";
import { writeNotes } from "../notes.ts";
import { answer, Failed, ROOT, tell } from "../run.ts";

/** Into the user's own plugins, where the hub shows it at once. */
export default async function create([id]: string[]) {
  if (id === undefined || !isPluginId(id)) throw new Failed("new <name>: small letters, digits and dashes");
  const home = new Home().make(), folder = path.join(home.own, id), title = id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");
  if (fs.existsSync(folder)) throw new Failed(`${folder} is already there`, "Change that one, or take another name");
  // Next to it first: the hub skips names with a dot and never sees half a plugin.
  const fresh = path.join(home.own, `.${id}`);
  fs.cpSync(path.join(ROOT, "templates/plugin"), fresh, { recursive: true });
  for (const file of fs.readdirSync(fresh)) fs.writeFileSync(path.join(fresh, file), fs.readFileSync(path.join(fresh, file), "utf8").replaceAll("{title}", title).replaceAll("{id}", id));
  fs.renameSync(fresh, folder);
  writeNotes(home);
  const data = path.join(home.data, id), guide = path.join(ROOT, "docs/plugins.md");
  tell(`${folder}\nIts data lies in ${data}\nGuide: ${guide}`);
  answer({ ok: true, folder, data, guide, next: { who: "agent", what: "Read the guide, change the files, then look at the pictures this takes", command: `node cli/main.ts check ${id}` } });
}
