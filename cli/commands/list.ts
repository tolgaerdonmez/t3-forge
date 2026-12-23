import path from "node:path";
import { Home } from "../../hub/home.ts";
import { answer, Failed, say } from "../run.ts";
import { stateOf } from "../state.ts";

/** What the hub says about every plugin, mistakes included. */
export default async function list() {
  const home = new Home(), { hub, plugins, waiting, next } = await stateOf(home);
  if (!hub.runs) throw new Failed("The hub doesn't answer", next ? `${next.what}${next.command ? `: ${next.command}` : ""}` : undefined);
  if (plugins.length === 0) say(`No plugins yet. They belong into ${home.own}`);
  for (const { id, version, folder, installed, problem, standsBack } of plugins) say(`${problem ? "FAIL " : "ok   "} ${id}  ${version}${installed ? "  installed" : ""}\n      ${folder}${problem ? `\n      ${problem}\n      log: ${path.join(home.logs, `${id}.log`)}` : ""}${standsBack.map(({ why, command }) => `\n      ${why} To change that: ${command}`).join("")}`);
  for (const ask of waiting) say(`waits ${ask.id}  ${ask.version}  for a yes at the bottom of T3 Code's sidebar`);
  answer({ ok: plugins.every(({ problem }) => problem === null), plugins, waiting });
}
