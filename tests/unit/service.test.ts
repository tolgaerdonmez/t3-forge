/** What `service install` writes. That launchd and systemd run it is tried by hand: checks leave no jobs on anyone's computer. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { CACHE } from "../../cli/run.ts";
import type { Job } from "../../cli/service/jobs.ts";
import { lastingNode, lastingPath } from "../../cli/service/lasting.ts";
import { launchd } from "../../cli/service/launchd.ts";
import { systemd } from "../../cli/service/systemd.ts";

fs.mkdirSync(CACHE, { recursive: true });
// Not the system's temporary folder: names in there are passed over.
const root = fs.realpathSync(fs.mkdtempSync(path.join(CACHE, "service-")));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const link = (to: string, from: string) => { fs.mkdirSync(path.dirname(path.join(root, from)), { recursive: true }); fs.symlinkSync(path.join(root, to), path.join(root, from)); };

test("the Node of Homebrew is named so that it is still there after an upgrade", () => {
  const real = path.join(root, "Cellar/node@26/26.14.0/bin/node");
  fs.mkdirSync(path.dirname(real), { recursive: true });
  fs.writeFileSync(real, "");
  link("Cellar/node@26/26.14.0", "opt/node@26");
  link("Cellar/node@26/26.14.0/bin/node", "bin/node");
  link("Cellar/node@26/26.14.0/bin/node", "fnm_multishells/12_34/bin/node");
  const passing = path.join(root, "fnm_multishells/12_34/bin"), bin = path.join(root, "bin");
  assert.equal(lastingNode(real, `${path.dirname(real)}:${passing}:${bin}`), path.join(bin, "node"));
  assert.equal(lastingNode(real, passing), path.join(root, "opt/node@26/bin/node"));
  assert.equal(lastingNode("/elsewhere/node", bin), "/elsewhere/node");
  assert.deepEqual(lastingPath(path.join(bin, "node"), `${passing}:relative:${bin}:/usr/bin`).split(":"), [bin, "/usr/bin", "/bin", "/usr/sbin", "/sbin"]);
});

const awkward = `/a b/50% $HOME & <c> "d"`, jobs: Job[] = [
  { name: "hub", command: ["/node", awkward, "hub"], env: { PATH: awkward }, log: "/log/@hub.log" },
  { name: "update", command: ["/node", "update"], env: {}, log: "/log/@update.log", every: 3600 },
];
test("launchd gets awkward names whole", { skip: process.platform !== "darwin" }, () => {
  const files = [...launchd("name", jobs, "/agents").files], read = files.map(([, text]) => JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", "-"], { input: text, encoding: "utf8" })) as Record<string, any>);
  assert.deepEqual(files.map(([file]) => file), ["/agents/name.hub.plist", "/agents/name.update.plist"]);
  assert.deepEqual(read[0]!.ProgramArguments, ["/node", awkward, "hub"]);
  assert.equal(read[0]!.EnvironmentVariables.PATH, awkward);
  assert.deepEqual([read[0]!.KeepAlive, read[0]!.RunAtLoad, read[1]!.KeepAlive, read[1]!.StartInterval], [true, true, undefined, 3600]);
});
test("systemd gets awkward names whole", () => {
  const files = systemd("name", jobs, "/units").files;
  assert.deepEqual([...files.keys()], ["/units/name-hub.service", "/units/name-update.service", "/units/name-update.timer"]);
  const hub = files.get("/units/name-hub.service")!;
  assert.match(hub, /^ExecStart="\/node" "\/a b\/50%% \$\$HOME & <c> \\"d\\"" "hub"$/m);
  assert.match(hub, /^Environment="PATH=\/a b\/50%% \$HOME & <c> \\"d\\""$/m);
  assert.match(hub, /^Restart=always$/m);
  assert.match(files.get("/units/name-update.timer")!, /^OnUnitActiveSec=3600$/m);
});
