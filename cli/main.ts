#!/usr/bin/env node
/** The command line. Each command is a small function; the work is in the other files. */
import { NAME } from "../shared/brand.ts";
import { visible } from "../shared/manifest.ts";
import { answerRest, Failed, requireNode, speakJson } from "./run.ts";

const COMMANDS: Record<string, { readonly help: string; readonly load: () => Promise<{ default: (args: string[]) => Promise<void> }> }> = {
  status: { help: "what is set up, what isn't, and what to do next", load: () => import("./commands/status.ts") },
  update: { help: "build the page for the T3 Code you have, check it, then switch to it", load: () => import("./commands/update.ts") },
  service: { help: "keep the hub running and the page up to date by themselves: install, remove", load: () => import("./commands/service.ts") },
  hub: { help: "run the hub, which hands your plugins to the page", load: () => import("./commands/hub.ts") },
  list: { help: "every plugin and what is wrong with it", load: () => import("./commands/list.ts") },
  new: { help: "start a plugin of your own from a template", load: () => import("./commands/new.ts") },
  check: { help: "run a plugin in every place and size, find its mistakes, take pictures. Read somebody else's first", load: () => import("./commands/plugin-check.ts") },
  install: { help: "bring somebody else's plugin; you say yes in T3 Code", load: () => import("./commands/install.ts") },
  remove: { help: "remove an installed plugin", load: () => import("./commands/remove.ts") },
  // For working on this repository:
  build: { help: "only the page, into a folder", load: () => import("./commands/build.ts") },
  "self-check": { help: "checks of this repository, all or some of unit contract api behaviour same looks", load: () => import("./commands/self-check.ts") },
  changes: { help: "what T3 Code changed at an attach point", load: () => import("./commands/changes.ts") },
};

const words = process.argv.slice(2), [name = "help", ...args] = words.filter((word) => word !== "--json");
if (words.includes("--json")) speakJson();
const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
if (!command) {
  console.log(`${NAME} <command> [--json]\n\n${Object.entries(COMMANDS).map(([key, { help }]) => `  ${key.padEnd(11)} ${help}`).join("\n")}\n\n--json: one JSON value on stdout, for agents. Everything else goes to stderr.`);
  process.exitCode = ["help", "--help", "-h"].includes(name) ? 0 : 2;
} else {
  try { requireNode(); await (await command.load()).default(args); answerRest(); }
  catch (error) {
    console.error(error instanceof Failed ? visible(`${error.message}${error.next ? `\nNext: ${error.next}` : ""}`) : error);
    answerRest(error instanceof Error ? error : new Error(String(error)));
    process.exitCode = 1;
  }
}
