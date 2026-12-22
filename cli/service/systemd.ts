import os from "node:os";
import path from "node:path";
import { Failed, run } from "../run.ts";
import type { Job, Manager } from "./jobs.ts";

/** "%" starts a name of systemd's in every value, "$" one of a variable in a command. */
const word = (value: string) => `"${value.replace(/[\\"]/g, "\\$&").replaceAll("%", "%%")}"`;
const service = (job: Job) => `[Unit]
Description=${job.every === undefined ? "Hands plugins to T3 Code" : "Fits the page with plugins to a new T3 Code"}

[Service]
${job.every === undefined ? "Restart=always\nRestartSec=5" : "Type=oneshot\nNice=10"}
ExecStart=${job.command.map((one) => word(one).replaceAll("$", "$$$$")).join(" ")}
${Object.entries(job.env).map(([name, value]) => `Environment=${word(`${name}=${value}`)}`).join("\n")}
StandardOutput=append:${job.log.replaceAll("%", "%%")}
StandardError=inherit
${job.every === undefined ? "\n[Install]\nWantedBy=default.target\n" : ""}`;
const timer = (job: Job) => `[Unit]
Description=Looks for a new T3 Code

[Timer]
OnStartupSec=${job.every}
OnUnitActiveSec=${job.every}

[Install]
WantedBy=timers.target
`;

export function systemd(name: string, jobs: readonly Job[], folder = path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "systemd/user")): Manager {
  const unitOf = (job: Job) => `${name}-${job.name}`, started = jobs.map((job) => `${unitOf(job)}.${job.every === undefined ? "service" : "timer"}`);
  const systemctl = (args: string[], allowFail = false) => run("systemctl", ["--user", ...args], { allowFail }).catch((error) => { throw new Failed(`${error instanceof Error ? error.message : error}\nIt needs systemd with a session of your user.`); });
  return {
    files: new Map(jobs.flatMap((job) => [[path.join(folder, `${unitOf(job)}.service`), service(job)], ...(job.every === undefined ? [] : [[path.join(folder, `${unitOf(job)}.timer`), timer(job)]])] as [string, string][])),
    async start() {
      await systemctl(["daemon-reload"]);
      await systemctl(["enable", ...started]);
      await systemctl(["restart", ...started]);
    },
    async stop() { await systemctl(["disable", "--now", ...started], true); await systemctl(["stop", ...jobs.map((job) => `${unitOf(job)}.service`)], true); },
    states: () => Promise.all(jobs.map(async (job, index) => {
      const show = async (unit: string) => Object.fromEntries((await systemctl(["show", unit, "--property=ActiveState,MainPID,Result"], true)).output.trim().split("\n").map((line) => line.split("=", 2) as [string, string]));
      const [main, own] = await Promise.all([show(started[index]!), show(`${unitOf(job)}.service`)]);
      return { name: job.name, known: main.ActiveState === "active" || main.ActiveState === "activating", pid: Number(own.MainPID) || null, note: own.Result && own.Result !== "success" ? `ended with "${own.Result}" the last time` : "" };
    })),
  };
}
