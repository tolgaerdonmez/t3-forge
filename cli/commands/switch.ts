import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import type { Clash } from "../../shared/protocol.ts";
import { answer, Failed, say } from "../run.ts";
import { askHub } from "../service/service.ts";
import { describeClash, stateOf } from "../state.ts";

/** What T3 Code's page "Plugins" does with its switches, for agents. */
async function turn(on: boolean, args: string[]) {
  const { values, positionals: [name, ...more] } = parseArgs({ args, allowPositionals: true, options: on ? { instead: { type: "boolean" }, beside: { type: "boolean" } } : {} }), { instead = false, beside = false } = values as { instead?: boolean; beside?: boolean };
  const word = on ? "on" : "off", home = new Home(), { hub, plugins } = await stateOf(home);
  if (name === undefined || more.length > 0) throw new Failed(`${word} <name>`, plugins.length > 0 ? `There are: ${plugins.map((one) => one.id).join(", ")}` : undefined);
  if (!hub.runs) throw new Failed("The hub doesn't answer, and it keeps what is on", "node cli/main.ts status");
  // Two of the same name lie in different folders; only the one that isn't there yet is meant.
  const named = plugins.filter((one) => one.key === name || one.id === name), meant = named.length > 1 ? named.filter((one) => one.on !== on) : named, [plugin] = meant;
  if (!plugin) throw new Failed(named.length > 0 ? `"${name}" is ${word} already` : `There is no plugin "${name}"`, `There are: ${plugins.map((one) => one.key).join(", ")}`);
  if (meant.length > 1) throw new Failed(`There are ${meant.length} with that name`, `Name one by its folder: ${meant.map((one) => one.key).join(", ")}`);
  const said = await askHub<{ clashes: Clash[] }>(home, "/switch", { key: plugin.key, on, instead, beside });
  if (said === null || said === "another program") throw new Failed(`The hub didn't switch "${name}"`, beside && !plugin.places.includes("beside") ? "It has nothing to draw beside answers" : "node cli/main.ts status");
  if (said.clashes.length > 0) {
    answer({ clashes: said.clashes.map(({ key, title, over }) => ({ key, title, over })) });
    throw new Failed(`${said.clashes.map(describeClash).join(". ")}. Nothing was changed`, `Ask the user which one they want. For this one instead: node cli/main.ts on ${plugin.key} --instead`);
  }
  say(`${plugin.id} is ${word}`);
  answer({ ok: true, key: plugin.key, on });
}
export const on = (args: string[]) => turn(true, args);
export const off = (args: string[]) => turn(false, args);
