/** Keeps the hub running and the page up to date, and takes both away again. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { pageInfo } from "../install-page.ts";
import { writeNotes } from "../notes.ts";
import { answer, confirm, Failed, ROOT, tell } from "../run.ts";
import type { Job, Manager } from "../service/jobs.ts";
import { canKeepRunning, hubAnswers, serviceOf, tail } from "../service/service.ts";

const UNDO = "node cli/main.ts service remove";
export default async function service(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { yes: { type: "boolean" } } }), [what] = positionals;
  if (what === "status") return (await import("./status.ts")).default();
  if (what !== "install" && what !== "remove") throw new Failed("service install [--yes] | service remove | service status");
  const home = new Home(), { jobs, manager } = serviceOf(home);
  await (what === "install" ? install(home, jobs, manager, values.yes === true) : remove(home, manager));
}

async function install(home: Home, jobs: readonly Job[], manager: Manager, yes: boolean) {
  if (!(await canKeepRunning())) throw new Failed("systemd has no session of this user here, so nothing can keep the hub running by itself", "By hand: node cli/main.ts update, then node cli/main.ts hub in a terminal that stays open");
  const { port } = home.config(), [hub] = await manager.states();
  if (!hub!.known) {
    const now = await hubAnswers(home);
    if (now === "our hub") throw new Failed("A hub runs already, started by hand", "End it, then repeat this. It takes over from there");
    if (now !== null) throw new Failed(`Another program answers on port ${port}`, `Write another one as "port" into ${path.join(home.root, "config.json")}, for example {"port": 4491}, and repeat this`);
  }
  const isFirst = pageInfo(home) === null, folders = ["Desktop", "Documents", "Downloads"].map((name) => path.join(os.homedir(), name) + path.sep);
  const files = Object.fromEntries(manager.files), command = jobs[0]!.command.slice(0, 2).join(" ");
  const notes = process.platform === "darwin" && [ROOT, home.root].some((folder) => folders.some((guarded) => folder.startsWith(guarded))) ? ["macOS keeps such jobs out of Desktop, Documents and Downloads. If the hub doesn't start, move the folder"] : [];
  tell(`Two things will happen by themselves while you are logged in:
  hub      hands your plugins to T3 Code, all the time, on 127.0.0.1:${port}
  update   looks once an hour whether T3 Code got a new version, and fits the page to it
${isFirst ? "\nFirst it builds the page for the T3 Code you have. That fetches T3 Code's source, about 2 GB with what it needs, and takes some minutes.\n" : ""}
They run ${command}, so leave this folder where it is. \`service remove\` takes them away.
It writes these files:
${[...manager.files].map(([file, text]) => `\n${file}\n${text.trimEnd().replace(/^/gm, "    ")}`).join("\n")}
${notes.map((note) => `\nnote  ${note}\n`).join("")}`);
  if (!yes && !(await confirm("Go on?"))) {
    answer({ ok: false, wantsYes: true, does: ["starts a program at login that hands plugins to T3 Code, only on this computer", "looks every hour whether T3 Code got a new version, and then builds and checks a page for it", ...(isFirst ? ["first fetches T3 Code's source and builds that page: about 2 GB and some minutes"] : [])], files, undo: UNDO, notes, next: { who: "user", what: "Tell the user what this does and ask. After their yes repeat it with --yes", command: "node cli/main.ts service install --yes" } });
    throw new Failed("Nothing was written", "Ask the user, then: node cli/main.ts service install --yes");
  }
  home.make();
  // The page first: when that fails, nothing is left behind that runs for nothing.
  if (isFirst) await (await import("./update.ts")).default([]);
  writeNotes(home);
  for (const [file, text] of manager.files) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  await manager.start();
  for (let tries = 0; (await hubAnswers(home)) !== "our hub"; tries++) {
    if (tries > 100) throw new Failed(`The hub doesn't answer. It said:\n${tail(jobs[0]!.log)}`, `Repair what it says, or take it away again: ${UNDO}`);
    await sleep(100);
  }
  tell(`ok    the hub runs, also after a restart\n\nIn T3 Code, once: View → Use Custom Frontend… → ${home.page}\nBack at any time: View → Restore Bundled Frontend${fs.readdirSync(home.own).length > 0 ? "" : "\nA first plugin:   node cli/main.ts new hello"}`);
  answer({ ok: true, page: home.page, files: Object.keys(files), undo: UNDO });
}

async function remove(home: Home, manager: Manager) {
  await manager.stop();
  const there = [...manager.files.keys()].filter((file) => fs.existsSync(file));
  for (const file of there) fs.rmSync(file);
  tell(there.length > 0 ? `removed\n${there.map((file) => `  ${file}`).join("\n")}\nYour plugins are still in ${home.root}. In T3 Code: View → Restore Bundled Frontend.` : "nothing to remove");
  answer({ ok: true, removed: there, kept: home.root, next: { who: "user", what: "In T3 Code's menu: View → Restore Bundled Frontend" } });
}
