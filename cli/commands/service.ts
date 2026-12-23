/** Keeps the hub running and the page up to date, and takes both away again. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { pageInfo } from "../install-page.ts";
import { NAME } from "../../shared/brand.ts";
import { writeNotes } from "../notes.ts";
import { freePort, howToMove } from "../ports.ts";
import { answer, confirm, Failed, ROOT, SIZE, tell } from "../run.ts";
import type { Job, Manager } from "../service/jobs.ts";
import { askHub, canKeepRunning, hubAnswers, serviceOf, tail } from "../service/service.ts";

const UNDO = "node cli/main.ts service remove";
const MORE = `Shall new versions of ${NAME} come by themselves, too? They run new code of the project here, after its checks passed on this computer`;
export default async function service(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { yes: { type: "boolean" }, upgrades: { type: "boolean" } } }), [what] = positionals;
  if (what === "status") return (await import("./status.ts")).default();
  if (what !== "install" && what !== "remove" && what !== "renew") throw new Failed("service install [--yes] [--upgrades] | service remove | service status");
  const home = new Home();
  if (what === "renew") return renew(home);
  const { jobs, manager } = serviceOf(home);
  await (what === "install" ? install(home, jobs, manager, values.yes === true, values.upgrades === true) : remove(home, manager));
}

async function install(home: Home, jobs: readonly Job[], manager: Manager, yes: boolean, upgrades: boolean) {
  if (!(await canKeepRunning())) throw new Failed("systemd has no session of this user here, so nothing can keep the hub running by itself", "By hand: node cli/main.ts update, then node cli/main.ts hub in a terminal that stays open");
  const { port } = home.config(), [hub] = await manager.states(), now = await hubAnswers(home), isFirst = pageInfo(home) === null;
  if (now === "another program") throw new Failed(`Another program answers on port ${port}`, howToMove(home, await freePort(home.config()), !isFirst, "repeat this"));
  if (now === "our hub" && !hub!.known) throw new Failed("A hub runs already, started by hand", "End it, then repeat this. It takes over from there");
  const folders = ["Desktop", "Documents", "Downloads"].map((name) => path.join(os.homedir(), name) + path.sep);
  const files = Object.fromEntries(manager.files), command = jobs[0]!.command.slice(0, 2).join(" ");
  const notes = process.platform === "darwin" && [ROOT, home.root].some((folder) => folders.some((guarded) => folder.startsWith(guarded))) ? ["macOS keeps such jobs out of Desktop, Documents and Downloads. If the hub doesn't start, move the folder"] : [];
  tell(`Two things will happen by themselves while you are logged in:
  hub      hands your mods to T3 Code, all the time, on 127.0.0.1:${port}
  update   looks once an hour whether T3 Code got a new version, and fits the page to it.
           Once a day it asks the project's address for a newer ${NAME}${upgrades || home.config().upgrades ? ", and brings it if its checks pass here" : " and tells you; it brings none by itself"}
${isFirst ? `\nFirst it builds the page for the T3 Code you have. That fetches T3 Code's source and what it needs, about ${SIZE.fetched}, keeps about ${SIZE.kept} in this folder, and takes some minutes.\n` : ""}
They run ${command}, so leave this folder where it is. \`service remove\` takes them away.
It writes these files:
${[...manager.files].map(([file, text]) => `\n${file}\n${text.trimEnd().replace(/^/gm, "    ")}`).join("\n")}
${notes.map((note) => `\nnote  ${note}\n`).join("")}`);
  if (!yes && !(await confirm("Go on?"))) {
    answer({ ok: false, wantsYes: true, does: ["starts a program at login that hands mods to T3 Code, only on this computer", "looks every hour whether T3 Code got a new version, and then builds and checks a page for it", `asks once a day whether there is a newer ${NAME}, and only tells`, ...(isFirst ? [`first fetches T3 Code's source and builds that page: about ${SIZE.fetched} to download, about ${SIZE.kept} on the disk, and some minutes`] : [])], files, undo: UNDO, notes, alsoAsk: { question: MORE, ifYes: "--upgrades", now: home.config().upgrades }, next: { who: "user", what: "Tell the user what this does and ask. After their yes repeat it with --yes", command: "node cli/main.ts service install --yes" } });
    throw new Failed("Nothing was written", "Ask the user, then: node cli/main.ts service install --yes");
  }
  home.make();
  if (upgrades || (!yes && !home.config().upgrades && (await confirm(MORE)))) fs.writeFileSync(home.configFile, `${JSON.stringify({ ...(fs.existsSync(home.configFile) ? (JSON.parse(fs.readFileSync(home.configFile, "utf8")) as object) : {}), upgrades: true }, null, 2)}\n`);
  // The page first: when that fails, nothing is left behind that runs for nothing.
  if (isFirst) await (await import("./update.ts")).default([]);
  writeNotes(home);
  for (const [file, text] of manager.files) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  await manager.start();
  for (let tries = 0; (await hubAnswers(home)) !== "our hub"; tries++) {
    if (tries > 100) throw new Failed(`The hub doesn't answer. It said:\n${tail(jobs[0]!.log)}`, `Repair what it says, or take it away again: ${UNDO}`);
    await sleep(100);
  }
  tell(`ok    the hub runs, also after a restart\n\nIn T3 Code, once: View → Use Custom Frontend… → ${home.page}\nBack at any time: View → Restore Bundled Frontend${fs.readdirSync(home.own).length > 0 ? "" : "\nA first mod:   node cli/main.ts new hello"}`);
  answer({ ok: true, page: home.page, files: Object.keys(files), undo: UNDO });
}

/** After an upgrade: the hub runs the code that lies here now. For that command only, so no help names it. */
async function renew(home: Home) {
  const { manager } = serviceOf(home), there = [...manager.files].filter(([file]) => fs.existsSync(file));
  const windows = async () => Number(await askHub<number>(home, "/windows")), hadWindow = (await windows()) > 0;
  if (there.length === 0) return tell((await hubAnswers(home)) === "our hub" ? "note  the hub was started by hand: end it and start it again" : "no hub runs");
  for (const [file, text] of there) fs.writeFileSync(file, text);
  await manager.start("hub");
  for (let tries = 0; (await hubAnswers(home)) !== "our hub"; tries++) { if (tries > 100) throw new Failed("The hub doesn't answer"); await sleep(100); }
  // T3 Code's window finds it again within seconds. Until then `status` would send the user to a menu for nothing.
  for (let tries = 0; hadWindow && tries < 60 && !((await windows()) > 0); tries++) await sleep(100);
}

async function remove(home: Home, manager: Manager) {
  await manager.stop();
  const there = [...manager.files.keys()].filter((file) => fs.existsSync(file));
  for (const file of there) fs.rmSync(file);
  tell(there.length > 0 ? `removed\n${there.map((file) => `  ${file}`).join("\n")}\nYour mods are still in ${home.root}. In T3 Code: View → Restore Bundled Frontend.` : "nothing to remove");
  answer({ ok: true, removed: there, kept: home.root, next: { who: "user", what: "In T3 Code's menu: View → Restore Bundled Frontend" } });
}
