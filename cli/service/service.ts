/** What runs by itself on this computer, whoever manages it. */
import fs from "node:fs";
import { connection, type Home } from "../../hub/home.ts";
import { Failed, run } from "../run.ts";
import { type Job, jobsOf, type Manager, serviceName } from "./jobs.ts";
import { launchd } from "./launchd.ts";
import { systemd } from "./systemd.ts";

const MAKE = { darwin: launchd, linux: systemd } as const;
export const isSupported = Object.hasOwn(MAKE, process.platform);
export function serviceOf(home: Home): { jobs: readonly Job[]; manager: Manager } {
  if (!isSupported) throw new Failed("Only macOS and Linux have something this can use", "Keep the command `hub` running another way");
  const jobs = jobsOf(home);
  return { jobs, manager: MAKE[process.platform as keyof typeof MAKE](serviceName(home), jobs) };
}

/** Not every Linux has systemd, and a container has no session. */
export const canKeepRunning = async () => isSupported && (process.platform !== "linux" || (await run("systemctl", ["--user", "show-environment"], { allowFail: true }).then(({ code }) => code === 0, () => false)));

/** Asked with the key, so another program on that port isn't taken for ours. With `told` it changes something there. */
export async function askHub<T>(home: Home, route: string, told?: unknown): Promise<T | "another program" | null> {
  const { hub, key } = fs.existsSync(home.root) ? connection(home) : { hub: `http://127.0.0.1:${home.config().port}`, key: "" }, response = await fetch(`${hub}${route}`, { ...(told === undefined ? {} : { method: "POST", body: JSON.stringify(told) }), headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (!response) return null;
  const said = response.ok && response.headers.get("content-type")?.includes("json") ? ((await response.json().catch(() => undefined)) as T | undefined) : undefined;
  return said === undefined ? "another program" : said;
}
export const hubAnswers = async (home: Home) => { const said = await askHub<unknown>(home, "/plugins"); return said === null || said === "another program" ? said : "our hub"; };

/** The first word of the command, as both write it. */
const NODE = /(?<=["<>])(\/[^"<>]*\/node)(?=["<>])/;
export const tail = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").slice(-8).join("\n") : "");

export interface ServiceState { readonly isInstalled: boolean; readonly problems: readonly string[] }
export async function serviceState(home: Home): Promise<ServiceState> {
  if (!isSupported) return { isInstalled: false, problems: [] };
  const { jobs, manager } = serviceOf(home), files = [...manager.files], there = files.filter(([file]) => fs.existsSync(file));
  if (there.length === 0) return { isInstalled: false, problems: [] };
  const problems: string[] = [];
  // Another terminal may have another PATH and another name for the same Node. Nothing else may differ.
  const same = (text: string) => text.replace(/PATH(<\/key><string>|=)[^<"]*/, "PATH").replace(NODE, "node");
  if (files.some(([file, text]) => !fs.existsSync(file) || same(fs.readFileSync(file, "utf8")) !== same(text))) problems.push("The files of the service are from another version or another folder");
  const node = there.map(([file]) => NODE.exec(fs.readFileSync(file, "utf8"))?.[1]).find((one) => one !== undefined && !fs.existsSync(one));
  if (node !== undefined) problems.push(`${node} is gone`);
  for (const state of await manager.states()) {
    const job = jobs.find((one) => one.name === state.name)!, runs = job.every === undefined ? state.pid !== null && (await hubAnswers(home)) === "our hub" : state.known;
    if (!runs || state.note) problems.push(`${job.name} ${runs ? state.note : state.known ? "runs, but doesn't answer" : "is off"}. Its log, ${job.log}:\n${tail(job.log)}`);
  }
  return { isInstalled: true, problems };
}
