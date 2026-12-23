/** What has to happen by itself, told the same way to launchd and systemd. */
import { createHash } from "node:crypto";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { envName, NAME } from "../../shared/brand.ts";
import { ROOT } from "../run.ts";
import { lastingNode, lastingPath } from "./lasting.ts";

export interface Job {
  readonly name: "hub" | "update";
  readonly command: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly log: string;
  /** Seconds between two runs; without it, the job always runs. */
  readonly every?: number;
}
export interface JobState { readonly name: Job["name"]; readonly known: boolean; readonly pid: number | null; readonly note: string }
export interface Manager {
  /** Every file it writes, by path. */
  readonly files: ReadonlyMap<string, string>;
  /** Also when an older one runs: that one ends first. `only`: for the update that brings a new hub, which must not end itself. */
  start(only?: Job["name"]): Promise<void>;
  stop(): Promise<void>;
  states(): Promise<readonly JobState[]>;
}

const isUsual = (home: Home) => home.root === Home.usual();
/** One per folder of mods, so a second one for trying things out doesn't take the first one's place. */
export const serviceName = (home: Home) => (isUsual(home) ? NAME : `${NAME}-${createHash("sha256").update(home.root).digest("hex").slice(0, 8)}`);

export function jobsOf(home: Home): readonly Job[] {
  const node = lastingNode(), start = [node, path.join(ROOT, "cli/main.ts")];
  const env = { PATH: lastingPath(node), ...(isUsual(home) ? {} : { [envName("HOME")]: home.root }) };
  // "@": no mod can have a log of that name.
  return [
    { name: "hub", command: [...start, "hub"], env, log: path.join(home.logs, "@hub.log") },
    { name: "update", command: [...start, "update", "--by-timer"], env, log: path.join(home.logs, "@update.log"), every: 3600 },
  ];
}
