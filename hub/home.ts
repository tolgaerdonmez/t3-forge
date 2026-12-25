/** The user's folder: own and installed mods, their data, the key, the built page. */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { envName, NAME } from "../shared/brand.ts";

/** T3 Code's page with mods for a browser. */
export interface Web {
  /** Where it listens, on this computer only. */
  readonly port: number;
  /** The one address browsers know it by, given by what the user puts in front of that port. */
  readonly address: string;
  /** The T3 Code server behind it. */
  readonly t3: string;
}
export interface Config {
  readonly port: number;
  /** Folders with mods of your own, besides `own/`. */
  readonly folders: readonly string[];
  /** Pages that may ask the hub anything. T3 Code's desktop window always may. */
  readonly origins: readonly string[];
  /** Where the installed T3 Code answers; null: look for the desktop app. Only asked for its version. */
  readonly t3: string | null;
  /** Null: only the desktop app has the page. */
  readonly web: Web | null;
  /** The user agreed that new versions of this project come by themselves. */
  readonly upgrades: boolean;
}
/** The desktop window's address. */
export const DESKTOP = "t3code://app";
const DEFAULTS: Config = { port: 4490, folders: [], origins: [DESKTOP], t3: null, web: null, upgrades: false };

function webOf({ port, address, t3 }: Partial<Web>, usual: string | null): Web {
  const at = typeof address === "string" && URL.canParse(address) ? new URL(address) : null;
  // A cookie and a session in the clear are for this computer alone.
  if (at === null || (at.protocol !== "https:" && !(at.protocol === "http:" && at.hostname === "127.0.0.1"))) throw new Error(`config.json: "web" needs an "address" that begins with https://`);
  if (!Number.isInteger(port)) throw new Error(`config.json: "web" needs a "port"`);
  return { port: port!, address: at.origin, t3: t3 ?? usual ?? "http://127.0.0.1:3773" };
}

export class Home {
  readonly root: string;
  static usual = () => path.join(os.homedir(), `.${NAME}`);
  constructor(root = process.env[envName("HOME")] ?? Home.usual()) {
    this.root = path.resolve(root);
  }
  /** Before anything is written. Whoever only looks leaves no folder behind. */
  make(): this {
    for (const dir of [this.root, this.own, this.installed, this.data, this.logs]) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    return this;
  }
  /** What the user set. It may be missing. */
  get configFile() { return path.join(this.root, "config.json"); }
  get own() { return path.join(this.root, "own"); }
  get installed() { return path.join(this.root, "installed"); }
  /** Fetched, but nobody agreed to it yet. Nothing in here runs. */
  get incoming() { return path.join(this.root, "incoming"); }
  /** What waits in there for the user's yes. */
  get asks() { return path.join(this.root, "asks.json"); }
  get data() { return path.join(this.root, "data"); }
  get logs() { return path.join(this.root, "log"); }
  get lockFile() { return path.join(this.root, "installed.json"); }
  /** Which mods are on. */
  get switches() { return path.join(this.root, "switches.json"); }
  /** The page T3 Code opens. */
  get page() { return path.join(this.root, "page"); }
  /** What that page was built from. */
  get pageInfo() { return path.join(this.root, "page.json"); }
  /** What is new out there. */
  get news() { return path.join(this.root, "news.json"); }
  /** There while an upgrade is on its way: what it needs to go on, or back. */
  get upgrading() { return path.join(this.root, "upgrading.json"); }
  /** Why the last new version of this project went back. Gone once one works. */
  get upgradeFailed() { return path.join(this.root, "upgrade-failed.md"); }
  /** There while the last update has failed. */
  get updateFailed() { return path.join(this.root, "update-failed.md"); }

  config(): Config {
    if (!fs.existsSync(this.configFile)) return DEFAULTS;
    const given = JSON.parse(fs.readFileSync(this.configFile, "utf8")) as Partial<Config>;
    return { ...DEFAULTS, ...given, web: given.web ? webOf(given.web, given.t3 ?? null) : null, upgrades: given.upgrades === true, origins: [DESKTOP, ...(given.origins ?? [])], folders: (given.folders ?? []).map((folder) => path.resolve(this.root, folder.replace(/^~(?=\/)/, os.homedir()))) };
  }

  /** Stays the same over restarts, because the built page carries it. */
  key(): string { return this.#secret("key"); }
  /** The page asks the hub's address with the key, whoever answers there. This one it keeps to itself: a script that runs in T3 Code's page has to be signed with it. */
  proof(): string { return this.#secret("proof"); }
  #secret(name: string): string {
    const file = path.join(this.root, name);
    try { fs.writeFileSync(file, randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    return fs.readFileSync(file, "utf8").trim();
  }
}

/** Written next to index.html. T3 Code serves that folder to its own window only. */
export const connection = (home: Home) => ({ hub: `http://127.0.0.1:${home.config().port}`, key: home.key(), proof: home.proof() });
