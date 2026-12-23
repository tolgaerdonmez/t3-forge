import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { isModId } from "../../shared/manifest.ts";
import { writeNotes } from "../notes.ts";
import { answer, Failed, ROOT, tell } from "../run.ts";

/** Into the user's own mods, where the hub shows it at once. */
export default async function create(args: string[]) {
  const { values, positionals: [id] } = parseArgs({ args, allowPositionals: true, options: { "with-workflow": { type: "boolean" }, full: { type: "boolean" } } });
  if (id === undefined || !isModId(id)) throw new Failed("new <name>: small letters, digits and dashes");
  const home = new Home().make(), folder = path.join(home.own, id), title = id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");
  if (fs.existsSync(folder)) throw new Failed(`${folder} is already there`, "Change that one, or take another name");
  // Next to it first: the hub skips names with a dot and never sees half a mod.
  const fresh = path.join(home.own, `.${id}`);
  fs.cpSync(path.join(ROOT, values.full ? "templates/full" : "templates/mod"), fresh, { recursive: true });
  for (const file of fs.readdirSync(fresh)) fs.writeFileSync(path.join(fresh, file), fs.readFileSync(path.join(fresh, file), "utf8").replaceAll("{title}", title).replaceAll("{id}", id));
  if (values["with-workflow"]) {
    const workflows = path.join(fresh, ".github/workflows"), { repository } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { repository: string };
    fs.mkdirSync(workflows, { recursive: true });
    fs.writeFileSync(path.join(workflows, "check-mod.yml"), fs.readFileSync(path.join(ROOT, "templates/workflow/check-mod.yml"), "utf8").replace("{repository}", repository));
  }
  fs.renameSync(fresh, folder);
  writeNotes(home);
  const data = path.join(home.data, id), guide = path.join(ROOT, "docs/mods.md");
  tell(`${folder}\nIts data lies in ${data}\nGuide: ${guide}`);
  answer({ ok: true, folder, data, guide, next: { who: "agent", what: "Read the guide, change the files, then look at the pictures this takes", command: `node cli/main.ts check ${id}` } });
}
