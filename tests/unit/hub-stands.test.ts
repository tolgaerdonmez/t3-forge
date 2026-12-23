/** What the hub stands: odd words from a server part, a file saved half way, names that mean something to JavaScript. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { ROOT } from "../../cli/run.ts";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { envName } from "../../shared/brand.ts";
import { parseManifest, warning } from "../../shared/manifest.ts";

const manifest = (more: object = {}) => JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, ...more });
const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A real hub in a process of its own, so its end can be seen. */
async function start(t: TestContext) {
  const home = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "review-"))).make();
  fs.writeFileSync(path.join(home.root, "config.json"), '{"port":0}');
  const child = spawn(process.execPath, [path.join(ROOT, "cli/main.ts"), "hub"], { env: { ...process.env, [envName("HOME")]: home.root }, stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  const port = await new Promise<string>((resolve) => { for (const from of [child.stdout, child.stderr]) from.on("data", (chunk) => { said += chunk; const found = /127\.0\.0\.1:(\d+)/.exec(said)?.[1]; if (found) resolve(found); }); });
  t.after(() => { child.kill(); fs.rmSync(home.root, { recursive: true, force: true }); });
  const put = (id: string, files: Record<string, string>) => { fs.mkdirSync(path.join(home.own, id), { recursive: true }); for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(home.own, id, name), text); };
  return { home, put, port, alive: () => assert.equal(child.exitCode, null, `the hub ended: ${said.slice(-600)}`) };
}

// Many libraries do this when they find a process channel, for pm2: process.send("ready").
for (const word of ['"ready"', "null", "5"]) test(`a server part that says ${word} on its channel doesn't end the hub`, async (t) => {
  const { home, put, alive } = await start(t);
  put("talks", { "index.html": "x", "server.js": `import fs from "node:fs"; process.send(${word}); fs.writeFileSync("ran", ""); export default () => {};`, "plugin.json": manifest({ server: "server.js" }) });
  // It has started when it left its mark. Nothing else says that the word was sent.
  for (let tries = 0; !fs.existsSync(path.join(home.data, "talks/ran")); tries++) { assert.ok(tries < 100, "the plugin never started"); await rest(50); }
  await rest(300);
  alive();
});

test("a config.json saved half way doesn't end the hub", async (t) => {
  const { home, put, alive } = await start(t);
  fs.writeFileSync(path.join(home.root, "config.json"), '{"port": 0, "folders": [');
  put("next", { "index.html": "x", "plugin.json": manifest() });
  await rest(1500);
  alive();
});

test("a plugin whose name every object knows is asked for like any other", () => {
  const home = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "review-"))), from = path.join(home.root, "from");
  fs.mkdirSync(from);
  fs.writeFileSync(path.join(from, "plugin.json"), manifest());
  fs.writeFileSync(path.join(from, "index.html"), "x");
  try { assert.equal(ask(home, "constructor", from, "a test").before, undefined); } finally { fs.rmSync(home.root, { recursive: true, force: true }); }
});

test("the warning says that a drawing beside answers hears threads' names", () => {
  const read = parseManifest(JSON.parse(manifest({ places: { beside: "beside.js" } })));
  assert.ok("manifest" in read);
  assert.match(warning(read.manifest), /threads' names/);
});
