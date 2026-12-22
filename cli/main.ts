#!/usr/bin/env node
/** The command line. Each command is a small function; the work is in the other files. */
import { NAME } from "../shared/brand.ts";
import { visible } from "../shared/manifest.ts";
import { Failed, requireNode } from "./run.ts";

requireNode();

const COMMANDS: Record<string, { readonly help: string; readonly load: () => Promise<{ default: (args: string[]) => Promise<void> }> }> = {
  update: { help: "build the page for the T3 Code you have, check it, then switch to it", load: () => import("./commands/update.ts") },
  service: { help: "keep the hub running and the page up to date by themselves: install, remove, status", load: () => import("./commands/service.ts") },
  hub: { help: "run the hub, which hands your plugins to the page", load: () => import("./commands/hub.ts") },
  list: { help: "every plugin and what is wrong with it", load: () => import("./commands/list.ts") },
  new: { help: "start a plugin of your own from a template", load: () => import("./commands/new.ts") },
  check: { help: "run a plugin in every place and size, find its mistakes, take pictures. Read somebody else's first", load: () => import("./commands/plugin-check.ts") },
  install: { help: "get somebody else's plugin, after you agreed to its files", load: () => import("./commands/install.ts") },
  remove: { help: "remove an installed plugin", load: () => import("./commands/remove.ts") },
  // For working on this repository:
  build: { help: "only the page, into a folder", load: () => import("./commands/build.ts") },
  "self-check": { help: "checks of this repository, all or some of unit contract api behaviour same looks", load: () => import("./commands/self-check.ts") },
  changes: { help: "what T3 Code changed at an attach point", load: () => import("./commands/changes.ts") },
};

const [name = "help", ...args] = process.argv.slice(2);
const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
if (!command) {
  console.log(`${NAME} <command>\n\n${Object.entries(COMMANDS).map(([key, { help }]) => `  ${key.padEnd(11)} ${help}`).join("\n")}`);
  process.exitCode = ["help", "--help", "-h"].includes(name) ? 0 : 2;
} else {
  try { await (await command.load()).default(args); }
  catch (error) {
    console.error(error instanceof Failed ? visible(error.message) : error);
    process.exitCode = 1;
  }
}
