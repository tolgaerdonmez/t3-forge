/** A page for agents in the user's folder. One that comes later knows nothing of today, but it finds this beside the mods. */
import fs from "node:fs";
import path from "node:path";
import type { Home } from "../hub/home.ts";
import { NAME } from "../shared/brand.ts";
import { ROOT } from "./run.ts";

export function writeNotes(home: Home) {
  const mark = `<!-- Written by ${NAME}. Changes are lost with the next setup. -->`, text = `${mark}
# T3 Code mods on this computer

- \`own/\`: mods of the user's own. Write and change them here; a save is on screen at once. Read ${path.join(ROOT, "docs/mods.md")} first.
- \`installed/\`: other people's. Never edit them: they stop loading. A copy in \`own/\` can be changed and runs without a question, so read all of it first and ask the user.
- \`data/<mod>/\`: what a mod keeps. \`log/<mod>.log\`: what went wrong.
- \`key\` and \`page/\` hold a secret. Leave them alone, and never copy them anywhere.

Commands, run in ${ROOT}:

    node cli/main.ts status --json          what works, and what to do next
    node cli/main.ts new <name>             start a mod; with --full one inside T3 Code itself (docs/full-access.md)
    node cli/main.ts check <name>           find its mistakes, take pictures; only for \`own/\`
    node cli/main.ts install <mod>       bring somebody else's; the user says yes in T3 Code
    node cli/main.ts service remove         stop what runs in the background

Setting up, updating, taking away: ${path.join(ROOT, "docs/for-agents.md")}
`;
  for (const [name, content] of [["AGENTS.md", text], ["CLAUDE.md", `${mark}\n@AGENTS.md\n`]] as const) {
    const file = path.join(home.root, name);
    // One the user wrote stays.
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8").startsWith(mark)) fs.writeFileSync(file, content);
  }
}
