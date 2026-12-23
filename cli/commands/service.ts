/** Keeps the hub running and the page up to date, and takes both away again. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { connection, Home } from "../../hub/home.ts";
import { pageInfo } from "../install-page.ts";
import { Failed, ROOT } from "../run.ts";
import { type Job, jobsOf, type Manager, serviceName } from "../service/jobs.ts";
import { launchd } from "../service/launchd.ts";
import { systemd } from "../service/systemd.ts";

const USAGE = "service install [--yes] | service remove | service status";
export default async function service(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { yes: { type: "boolean" } } }), [what] = positionals;
  const home = new Home(), jobs = jobsOf(home), make = { darwin: launchd, linux: systemd }[process.platform as string];
  if (!make) throw new Failed("Only macOS and Linux have something this can use. Keep the command `hub` running another way.");
  const manager = make(serviceName(home), jobs);
  if (what === "install") return install(home, jobs, manager, values.yes === true);
  if (what === "remove") return remove(home, manager);
  if (what === "status") return status(home, jobs, manager);
  throw new Failed(USAGE);
}

async function answers(home: Home): Promise<"our hub" | "another program" | null> {
  const { hub, key } = connection(home), response = await fetch(`${hub}/plugins`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (!response) return null;
  return response.ok && Array.isArray(await response.json().catch(() => null)) ? "our hub" : "another program";
}

async function install(home: Home, jobs: readonly Job[], manager: Manager, yes: boolean) {
  const { port } = home.config(), [hub] = await manager.states();
  if (!hub!.known) {
    const now = await answers(home);
    if (now === "our hub") throw new Failed("A hub runs already, started by hand. End it first, then this can take over.");
    if (now !== null) throw new Failed(`Another program answers on port ${port}. Name another one as "port" in ${path.join(home.root, "config.json")}`);
  }
  const isFirst = pageInfo(home) === null, folders = ["Desktop", "Documents", "Downloads"].map((name) => path.join(os.homedir(), name) + path.sep);
  console.log(`Two things will happen by themselves while you are logged in:
  hub      hands your plugins to T3 Code, all the time
  update   looks once an hour whether T3 Code got a new version, and fits the page to it
${isFirst ? "\nFirst it builds the page for the T3 Code you have. That fetches T3 Code's source and a browser for the checks, and takes some minutes.\n" : ""}
They run ${jobs[0]!.command.slice(0, 2).join(" ")}, so leave this folder where it is. \`service remove\` takes them away.
It writes these files:
${[...manager.files].map(([file, text]) => `\n${file}\n${text.trimEnd().replace(/^/gm, "    ")}`).join("\n")}
`);
  if (process.platform === "darwin" && [ROOT, home.root].some((folder) => folders.some((guarded) => folder.startsWith(guarded)))) console.log("note  macOS keeps such jobs out of Desktop, Documents and Downloads. If the hub doesn't start, move the folder.\n");
  if (!yes) {
    if (!process.stdin.isTTY) throw new Failed("Nothing is written yet. To go on: service install --yes");
    const ask = createInterface({ input: process.stdin, output: process.stdout }), said = await ask.question("Go on? [y/N] ");
    ask.close();
    if (!/^y(es)?$/i.test(said.trim())) throw new Failed("Nothing was written.");
  }
  // The page first: when that fails, nothing is left behind that runs for nothing.
  if (isFirst) await (await import("./update.ts")).default([]);
  for (const [file, text] of manager.files) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  await manager.start();
  for (let tries = 0; (await answers(home)) !== "our hub"; tries++) {
    if (tries > 100) throw new Failed(`The hub doesn't answer. It said:\n${tail(jobs[0]!.log)}\n\n\`service remove\` takes it away again.`);
    await sleep(100);
  }
  console.log(`ok    the hub runs, also after a restart\n\nIn T3 Code, once: View → Use Custom Frontend… → ${home.page}\nBack at any time: View → Restore Bundled Frontend${fs.readdirSync(home.own).length > 0 ? "" : "\nA first plugin:   node cli/main.ts new hello"}`);
}

async function remove(home: Home, manager: Manager) {
  await manager.stop();
  const there = [...manager.files.keys()].filter((file) => fs.existsSync(file));
  for (const file of there) fs.rmSync(file);
  console.log(there.length > 0 ? `removed\n${there.map((file) => `  ${file}`).join("\n")}\nYour plugins are still in ${home.root}. In T3 Code: View → Restore Bundled Frontend.` : "nothing to remove");
}

async function status(home: Home, jobs: readonly Job[], manager: Manager) {
  const files = [...manager.files], there = files.filter(([file]) => fs.existsSync(file));
  if (there.length === 0) { console.log(`not installed${(await answers(home)) === "our hub" ? "; a hub runs, started by hand" : ""}`); return; }
  const problems: string[] = [];
  // Another terminal may have another PATH and another name for the same Node. Nothing else may differ.
  const same = (text: string) => text.replace(/PATH(<\/key><string>|=)[^<"]*/, "PATH").replace(NODE, "node");
  if (files.some(([file, text]) => !fs.existsSync(file) || same(fs.readFileSync(file, "utf8")) !== same(text))) problems.push("This version, or this folder, needs other files than the ones that are there. Run it again: service install");
  const node = there.map(([file]) => NODE.exec(fs.readFileSync(file, "utf8"))?.[1]).find((one) => one !== undefined && !fs.existsSync(one));
  if (node !== undefined) problems.push(`${node} is gone. Run it again: service install`);
  for (const state of await manager.states()) {
    const job = jobs.find((one) => one.name === state.name)!, runs = job.every === undefined ? state.pid !== null && (await answers(home)) === "our hub" : state.known;
    console.log(`${runs ? "ok   " : "FAIL "} ${job.name.padEnd(7)} ${job.every !== undefined ? (state.known ? "once an hour" : "is off") : runs ? `runs, pid ${state.pid}` : state.known ? "doesn't answer" : "is off"}${state.note ? `, ${state.note}` : ""}`);
    if (!runs || state.note) console.log(`      log: ${job.log}${tail(job.log).replace(/^/gm, "\n      ").replace(/\n\n/g, "\n")}`);
    if (!runs) problems.push(`${job.name} isn't running. Run it again: service install`);
  }
  if (problems.length > 0) throw new Failed(problems.join("\n"));
}
/** The first word of the command, as both write it. */
const NODE = /(?<=["<>])(\/[^"<>]*\/node)(?=["<>])/;
const tail = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").slice(-8).join("\n") : "");
