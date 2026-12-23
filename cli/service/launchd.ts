import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Failed, run } from "../run.ts";
import type { Job, Manager } from "./jobs.ts";

const text = (value: string) => value.replace(/[<>&]/g, (char) => `&#${char.charCodeAt(0)};`);
const string = (value: string) => `<string>${text(value)}</string>`;
const plist = (label: string, job: Job) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${string(label)}
  <key>ProgramArguments</key>
  <array>${job.command.map((word) => `\n    ${string(word)}`).join("")}
  </array>
  <key>EnvironmentVariables</key>
  <dict>${Object.entries(job.env).map(([name, value]) => `\n    <key>${text(name)}</key>${string(value)}`).join("")}
  </dict>
  <key>StandardOutPath</key>${string(job.log)}
  <key>StandardErrorPath</key>${string(job.log)}
  ${job.every === undefined ? "<key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><true/>" : `<key>StartInterval</key><integer>${job.every}</integer>\n  <key>ProcessType</key><string>Background</string>`}
</dict>
</plist>
`;

export function launchd(name: string, jobs: readonly Job[], folder = path.join(os.homedir(), "Library/LaunchAgents")): Manager {
  const domain = `gui/${process.getuid!()}`, labelOf = (job: Job) => `${name}.${job.name}`, fileOf = (job: Job) => path.join(folder, `${labelOf(job)}.plist`);
  const launchctl = (...args: string[]) => run("launchctl", args, { allowFail: true });
  const print = async (job: Job) => { const { code, output } = await launchctl("print", `${domain}/${labelOf(job)}`); return code === 0 ? output : null; };

  /** launchctl answers before the job has ended, and refuses a new one of that name until then. */
  async function stop(some = jobs) {
    for (const job of some) if ((await print(job)) !== null) await launchctl("bootout", `${domain}/${labelOf(job)}`);
    for (const job of some) for (let tries = 0; (await print(job)) !== null; tries++) { if (tries > 250) throw new Failed(`${labelOf(job)} doesn't end`); await sleep(100); }
  }
  async function start(only?: Job["name"]) {
    const some = jobs.filter(({ name }) => only === undefined || name === only);
    await stop(some);
    const { output: switches } = await launchctl("print-disabled", domain);
    for (const job of some) {
      // Switched off by hand earlier, it would never start. macOS keeps a line about every job this is called for, so only then.
      if (new RegExp(`"${labelOf(job)}" => (disabled|true)`).test(switches)) await launchctl("enable", `${domain}/${labelOf(job)}`);
      for (let tries = 0; ; tries++) {
        const { code, output } = await launchctl("bootstrap", domain, fileOf(job));
        if (code === 0) break;
        if (tries === 10) throw new Failed(`launchctl didn't take ${fileOf(job)}: ${output.trim()}`);
        await sleep(500);
      }
    }
  }
  return {
    files: new Map(jobs.map((job) => [fileOf(job), plist(labelOf(job), job)])), start, stop: () => stop(),
    states: () => Promise.all(jobs.map(async (job) => {
      const output = await print(job), pid = /^\tpid = (\d+)/m.exec(output ?? "")?.[1], code = /^\tlast exit code = (\d+)/m.exec(output ?? "")?.[1];
      return { name: job.name, known: output !== null, pid: pid ? Number(pid) : null, note: code && code !== "0" ? `ended with ${code} the last time` : "" };
    })),
  };
}
