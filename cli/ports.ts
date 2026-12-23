/** Another port for the hub, when some other program has the one it wants. */
import fs from "node:fs";
import net from "node:net";
import type { Config, Home } from "../hub/home.ts";

/** docs/running.md gives it to the page for a phone. */
export const PHONE_PORT = 4491;

const answers = (port: number) => new Promise<boolean>((resolve) => { const to = net.connect(port, "127.0.0.1", () => { to.destroy(); resolve(true); }).once("error", () => resolve(false)); });

/** Free at this moment, and not promised to anything else of ours. */
export async function freePort({ port, web }: Pick<Config, "port" | "web">): Promise<number> {
  // Not by trying to listen: beside a program that listens on every address, macOS allows that, too.
  for (let one = port < 65_000 ? port + 1 : PHONE_PORT; ; one++) if (one !== web?.port && one !== PHONE_PORT && !(await answers(one))) return one;
}

/** `then`: what comes after it. A built page has the old port in it. */
export const howToMove = (home: Home, free: number, isBuilt: boolean, then: string) =>
  `Write "port": ${free}, which is free now, into ${home.configFile}${fs.existsSync(home.configFile) ? " and keep what else is in it" : `, so the file is {"port": ${free}}`}. ${isBuilt ? "Then tell the page with node cli/main.ts update --again, and " : "Then "}${then}`;
