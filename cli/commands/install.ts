/** Brings somebody else's mod. It runs only after the user's yes in T3 Code's window. A question here could be answered by an agent, too. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ask, mark } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { isModId, NEEDS_NEWER } from "../../shared/manifest.ts";
import type { Ask, ModInfo } from "../../shared/protocol.ts";
import { fetchMod, USAGE } from "../fetch-mod.ts";
import { answer, Failed, modsOf, ROOT, run, say } from "../run.ts";
import { askHub } from "../service/service.ts";
import { describeClash } from "../state.ts";

export default async function install(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { folder: { type: "string" }, as: { type: "string" } } }), [given] = positionals;
  if (given === undefined) throw new Failed(USAGE, `From this project there are: ${modsOf(ROOT).map((one) => path.basename(one)).join(", ")}`);
  const home = new Home().make(), found = await fetchMod(given, values.folder, home), id = (values.as ?? found.id).toLowerCase();
  try {
    if (!isModId(id)) throw new Failed(`"${id}" can't be a mod's name`, `Give it one of small letters, digits and dashes: install ${given} --as <name>`);
    let asked: Ask;
    try { asked = ask(home, id, found.folder, found.source, found.isOurs); }
    catch (error) { const said = error instanceof Error ? error.message : String(error); throw new Failed(said, NEEDS_NEWER.test(said) ? "Ask the user whether to bring the newest version of this project: node cli/main.ts upgrade" : "Only whoever wrote the mod can repair this"); }
    if (found.ref) mark(home, id, { ref: found.ref });
    await question(home, asked);
  } finally { found.clear(); }
}

async function question(home: Home, asked: Ask) {
  const files = path.join(home.incoming, asked.id), target = path.join(home.installed, asked.id);
  // Apart, so a version can't pass for the origin.
  say(`${asked.title}, version ${asked.version}\nfrom ${asked.source}\n${asked.rights.map((right) => `  ${asked.before && !asked.before.rights.includes(right) ? "NEW: " : ""}${right}`).join("\n") || "  asks for nothing"}\n\n${asked.warning}`);
  if (asked.before && fs.existsSync(target)) say(`\n${(await run("git", ["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--", target, files], { allowFail: true })).output.trim() || "No file differs from the installed one."}`);
  say(`\nIts files, not installed yet: ${files}`);
  const listed = await askHub<ModInfo[]>(home, "/mods"), clashes = (Array.isArray(listed) ? listed : []).find(({ asks }) => asks?.id === asked.id)?.clashes ?? [];
  if (clashes.length > 0) say(`\nnote  ${clashes.map(describeClash).join(". ")}. The question in T3 Code lets the user choose; without a choice this one comes switched off`);
  const windows = await askHub<number>(home, "/windows"), isSeen = typeof windows === "number" && windows > 0;
  const next = { who: "user", what: `Read the files in ${files} and tell the user in plain words what this mod does and may do. ${isSeen ? "" : "T3 Code's window doesn't show the page with the mods yet: `status` says what is missing. "}Then the user presses "${asked.before ? "Update" : "Install"} “${asked.title}”?" at the bottom of T3 Code's sidebar. There is no command for that yes: it is theirs. \`status\` tells whether they pressed; if it neither waits nor is installed, they said no`, command: "node cli/main.ts status --json" };
  say(`\nNext, by the user: ${next.what}`);
  answer({ ok: true, state: "waiting", files, ...asked, clashes: clashes.map(({ key, title, over }) => ({ key, title, over })), next });
}
