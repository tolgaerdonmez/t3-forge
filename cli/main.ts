#!/usr/bin/env node
/** The command line. Each command is a small function; the work is in the other files. */
import { NAME } from "../shared/brand.ts";
import { visible } from "../shared/manifest.ts";
import { Failed, finish, requireNode, speakJson } from "./run.ts";

const COMMANDS: Record<string, { readonly help: string; /** What follows its name. */ readonly usage?: string; readonly load: () => Promise<{ default: (args: string[]) => Promise<void> }> }> = {
  status: { help: "what is set up, what isn't, and what to do next", load: () => import("./commands/status.ts") },
  update: { help: "build the page for the T3 Code you have, check it, then switch to it", usage: "[--t3 <version>] [--again] [--thorough]", load: () => import("./commands/update.ts") },
  upgrade: { help: "bring the newest version of this project, or stay as before if it doesn't work here", load: () => import("./commands/upgrade.ts") },
  service: { help: "keep the hub running and the page up to date by themselves: install, remove", usage: "install [--yes] [--upgrades] | remove | status", load: () => import("./commands/service.ts") },
  hub: { help: "run the hub, which hands your mods to the page", usage: "[--port <number>]", load: () => import("./commands/hub.ts") },
  list: { help: "every mod and what is wrong with it", load: () => import("./commands/list.ts") },
  new: { help: "start a mod of your own from a template", usage: "<name> [--with-workflow]", load: () => import("./commands/new.ts") },
  check: { help: "run a mod of the user's own in every place and size, find its mistakes, take pictures", usage: "<name | ./folder>", load: () => import("./commands/mod-check.ts") },
  install: { help: "bring somebody else's mod; you say yes in T3 Code", usage: "<name | ./folder | git address> [--folder <folder in the repository>] [--as <name>]", load: () => import("./commands/install.ts") },
  outdated: { help: "ask where installed mods came from whether there is a newer version", load: () => import("./commands/outdated.ts") },
  "update-mods": { help: "the same, and put the updates into the sidebar, where you say yes", load: () => import("./commands/outdated.ts").then(({ updateMods }) => ({ default: updateMods })) },
  on: { help: "switch a mod on. --instead: and off those it can't be on with. --beside: it draws beside answers. --start: a phone shows it first", usage: "<name> [--instead] [--beside] [--start]", load: () => import("./commands/switch.ts").then(({ on }) => ({ default: on })) },
  off: { help: "switch a mod off. It stays, with its data", usage: "<name>", load: () => import("./commands/switch.ts").then(({ off }) => ({ default: off })) },
  remove: { help: "remove an installed mod", usage: "<name>", load: () => import("./commands/remove.ts") },
  // For working on this repository:
  build: { help: "only the page, into a folder", usage: "<folder> [--t3 <version>]", load: () => import("./commands/build.ts") },
  "self-check": { help: "checks of this repository, all of them or only the parts you name", usage: "[unit] [contract] [api] [behaviour] [same] [looks] [--t3 <version>] [--pin]", load: () => import("./commands/self-check.ts") },
  changes: { help: "what T3 Code changed at an attach point", usage: "<point | all> [version]", load: () => import("./commands/changes.ts") },
};

const HELP = ["--help", "-h"], words = process.argv.slice(2), [name = "help", ...args] = words.filter((word) => word !== "--json");
if (words.includes("--json")) speakJson();
const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
if (!command) {
  console.log(`${NAME} <command> [--json]\n\n${Object.entries(COMMANDS).map(([key, { help }]) => `  ${key.padEnd(11)} ${help}`).join("\n")}\n\n--json: one JSON value on stdout, for agents. Everything else goes to stderr.`);
  process.exitCode = ["help", ...HELP].includes(name) ? 0 : 2;
} else if (args.some((word) => HELP.includes(word))) console.log(`node cli/main.ts ${[name, command.usage].filter(Boolean).join(" ")} [--json]\n\n${command.help}`);
else {
  try { requireNode(); await (await command.load()).default(args); finish(); }
  catch (caught) {
    // A word the command doesn't know.
    const error = (caught as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? new Failed((caught as Error).message, `node cli/main.ts ${name} --help`) : caught;
    console.error(error instanceof Failed ? visible(`${error.message}${error.next ? `\nNext: ${error.next}` : ""}`) : error);
    finish(error instanceof Error ? error : new Error(String(error)));
    process.exitCode = 1;
  }
}
