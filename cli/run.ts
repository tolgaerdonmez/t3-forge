import { spawn } from "node:child_process";
import path from "node:path";
import { visible } from "../shared/manifest.ts";

export const ROOT = path.join(import.meta.dirname, "..");
export const CACHE = path.join(ROOT, ".cache");

export class Failed extends Error {}
/** For anything a plugin had a hand in. */
export const say = (text: string) => console.log(visible(text));

/** T3 Code's build and server need it, and fail with riddles on an older one. */
export function requireNode() {
  if (Number(process.versions.node.split(".")[0]) >= 26) return;
  console.error(`Node 26 or newer is needed, this is ${process.versions.node}.`);
  process.exit(1);
}

/** Runs a program and gives back what it printed. A failure carries the end of it. */
export function run(command: string, args: readonly string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; allowFail?: boolean } = {}): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd ?? ROOT, env: { ...process.env, ...options.env }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => reject(new Failed(`${command}: ${error.message}`)));
    child.on("close", (code) => {
      if (code === 0 || options.allowFail) resolve({ code: code ?? 1, output });
      else reject(new Failed(`${[command, ...args].join(" ").slice(0, 200)} ended with ${code}\n${output.trim().split("\n").slice(-25).join("\n")}`));
    });
  });
}

const PNPM = "12.9.0";
/** The installed pnpm, or `version` through npx, so nothing has to be installed for good. */
export async function pnpm(args: readonly string[], options: { cwd?: string; version?: string } = {}) {
  const own = await run("pnpm", ["--version"], { allowFail: true }).catch(() => null);
  const [command, first] = own?.code === 0 ? ["pnpm", []] : ["npx", ["--yes", `pnpm@${options.version ?? PNPM}`]];
  return run(command as string, [...(first as string[]), ...args], { ...(options.cwd ? { cwd: options.cwd } : {}), env: { CI: "1" } });
}

/** Says what happens, with how long it took. */
export async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now(), took = () => `${((performance.now() - start) / 1000).toFixed(1)} s`;
  try {
    const value = await work();
    console.log(`ok    ${name} (${took()})`);
    return value;
  } catch (error) {
    console.log(`FAIL  ${name} (${took()})`);
    throw error;
  }
}
