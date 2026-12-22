#!/usr/bin/env node
/** The command line. Each command is a small function; the work is in the other files. */
import { NAME } from "../shared/brand.ts";
import { Failed, requireNode } from "./run.ts";

requireNode();

const COMMANDS: Record<string, { readonly help: string; readonly load: () => Promise<{ default: (args: string[]) => Promise<void> }> }> = {
  hub: { help: "run the hub, which hands plugins to the page", load: () => import("./commands/hub.ts") },
  build: { help: "fetch the pinned T3 Code, check that the host fits, build the page", load: () => import("./commands/build.ts") },
  "self-check": { help: "every check of this repository; or only some: unit contract api behaviour looks", load: () => import("./commands/check.ts") },
};

const [name = "help", ...args] = process.argv.slice(2);
const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
if (!command) {
  console.log(`${NAME} <command>\n\n${Object.entries(COMMANDS).map(([key, { help }]) => `  ${key.padEnd(11)} ${help}`).join("\n")}`);
  process.exitCode = ["help", "--help", "-h"].includes(name) ? 0 : 2;
} else {
  try { await (await command.load()).default(args); }
  catch (error) {
    console.error(error instanceof Failed ? error.message : error);
    process.exitCode = 1;
  }
}
