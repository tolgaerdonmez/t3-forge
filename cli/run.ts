import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { envName } from "../shared/brand.ts";
import { visible } from "../shared/manifest.ts";

export const ROOT = path.join(import.meta.dirname, "..");
export const CACHE = path.join(ROOT, ".cache");

/** `next`: what to do now, for a person and for an agent. */
export class Failed extends Error {
  readonly next: string | undefined;
  constructor(message: string, next?: string) { super(message); this.next = next; }
}

let isJson = false;
/** For an agent: one JSON value on stdout, and what people read on stderr. */
export const speakJson = () => { isJson = true; };
export const tell = (text: string) => { if (isJson) console.error(text); else console.log(text); };
/** For anything a mod had a hand in. */
export const say = (text: string) => tell(visible(text));
/** What a command found, for --json. One command may use another; the last one's answer counts. */
let found: object | null = null;
export const answer = (value: object) => { found = value; };
/** Called once, when the command has ended. A command without an answer has nothing to add to "ok". */
export function finish(failed?: Error) {
  if (!isJson) return;
  const { ok, ...known } = (found ?? {}) as { ok?: boolean };
  const value = failed ? { ok: false, ...known, ...(ok === false ? {} : { problem: failed.message, ...(failed instanceof Failed && failed.next ? { next: failed.next } : {}) }) } : (found ?? { ok: true });
  console.log(JSON.stringify(value, null, 2));
}

/** Asks whoever sits at the terminal. An agent mostly has none: there it is a no, and the caller says how the user can say yes. */
export async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY || isJson) return false;
  const ask = createInterface({ input: process.stdin, output: process.stdout }), said = await ask.question(`${question} [y/N] `);
  ask.close();
  return /^y(es)?$/i.test(said.trim());
}

/** `templates`: what looks like a mod in there is one to begin with, here and in others' repositories. */
const NO_MODS = new Set(["node_modules", "templates"]);
/** Folders with a mod.json, at most two levels down. */
export function modsOf(root: string): string[] {
  const at = (folder: string) => !fs.existsSync(folder) ? [] : fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !NO_MODS.has(entry.name)).map((entry) => path.join(folder, entry.name));
  return at(root).flatMap((one) => [one, ...at(one)]).filter((one) => fs.existsSync(path.join(one, "mod.json"))).sort();
}

/** T3 Code's build and server need it, and fail with riddles on an older one. */
export function requireNode() {
  if (Number(process.versions.node.split(".")[0]) >= 26) return;
  throw new Failed(`Node 26 or newer is needed, this is ${process.versions.node}`, "Install Node 26 the way this computer gets its other tools, then run the same command with it");
}

/** Whoever has the other end may say little or nothing for ever, and the timer would wait with it. */
export const FETCH_MS = Number(process.env[envName("FETCH_MS")]) || 300_000;
/** Runs a program and gives back what it printed. A failure carries the end of it. */
export function run(command: string, args: readonly string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; allowFail?: boolean; /** In milliseconds; then it is ended. */ most?: number } = {}): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd ?? ROOT, env: { ...process.env, ...options.env }, stdio: ["ignore", "pipe", "pipe"] });
    // What it started may live on for a while and hold on to what we read, so that ends, too.
    const late = options.most === undefined ? undefined : setTimeout(() => { child.kill(); child.stdout.destroy(); child.stderr.destroy(); }, options.most);
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => { clearTimeout(late); reject(new Failed(`${command}: ${error.message}`)); });
    child.on("close", (code) => {
      clearTimeout(late);
      if (code === 0 || options.allowFail) resolve({ code: code ?? 1, output });
      else reject(new Failed(`${[command, ...args].join(" ").slice(0, 200)} ended with ${code}\n${output.trim().split("\n").slice(-25).join("\n")}`));
    });
  });
}

const PNPM = "12.9.0";
/**
 * A first page, measured on an empty disk: what comes over the network, what stays. The docs say the same numbers, and a
 * check compares them. `du` counts more, because files are shared.
 */
export const SIZE = { fetched: "1 GB", kept: "4 GB" };
/** pnpm and npm keep what they fetch in the user's home. Kept in here, it goes when this folder does. */
const DOWNLOADS = path.join(CACHE, "downloads"), IN_HERE = { npm_config_cache: path.join(DOWNLOADS, "npm"), PNPM_HOME: path.join(DOWNLOADS, "pnpm"), XDG_DATA_HOME: path.join(DOWNLOADS, "data"), XDG_CACHE_HOME: path.join(DOWNLOADS, "cache"), XDG_STATE_HOME: path.join(DOWNLOADS, "state") };
/** The installed pnpm, or `version` through npx, so nothing has to be installed for good. */
export async function pnpm(args: readonly string[], options: { cwd?: string; version?: string } = {}) {
  const own = await run("pnpm", ["--version"], { allowFail: true, env: IN_HERE }).catch(() => null);
  const [command, first] = own?.code === 0 ? ["pnpm", []] : ["npx", ["--yes", `pnpm@${options.version ?? PNPM}`]];
  return run(command as string, [...(first as string[]), `--config.store-dir=${path.join(DOWNLOADS, "store")}`, ...args], { ...(options.cwd ? { cwd: options.cwd } : {}), env: { ...IN_HERE, CI: "1" } });
}

/** Says what happens, with how long it took. */
export async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now(), took = () => `${((performance.now() - start) / 1000).toFixed(1)} s`;
  try {
    const value = await work();
    tell(`ok    ${name} (${took()})`);
    return value;
  } catch (error) {
    tell(`FAIL  ${name} (${took()})`);
    throw error;
  }
}
