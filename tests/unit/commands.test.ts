/** The commands that write into the user's folder. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { installedVersion } from "../../cli/commands/update.ts";
import { installPage, pageInfo } from "../../cli/install-page.ts";
import { ROOT } from "../../cli/run.ts";
import { Home } from "../../hub/home.ts";
import { readLock } from "../../hub/lock.ts";
import { CONNECTION_FILE, envName } from "../../shared/brand.ts";

const made: string[] = [];
const temp = () => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), "commands-")); made.push(folder); return folder; };
after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });
const command = (home: string, ...args: string[]) => { const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(ROOT, "cli/main.ts"), ...args], { env: { ...process.env, [envName("HOME")]: home }, encoding: "utf8" }); return { status, said: stdout + stderr }; };

test("install waits for a yes to exactly these files, and says what is new in an update", () => {
  const home = temp(), source = path.join(temp(), "word-count"), installed = path.join(home, "installed/word-count");
  const write = (file: string, text: string) => fs.writeFileSync(path.join(source, file), text);
  const manifest = (more: object) => JSON.stringify({ api: 1, title: "Word count", icon: "1", version: "1", places: { panel: "index.html" }, ...more });
  fs.mkdirSync(source);
  write("plugin.json", manifest({})); write("index.html", "<p>one");
  const code = () => /--agree (\w+)/.exec(command(home, "install", source).said)![1]!;

  assert.match(command(home, "install", source).said, /asks for nothing[^]*Nothing is installed yet/);
  assert.equal(fs.existsSync(installed), false);
  const agreed = code();
  write("index.html", "<p>swapped");
  assert.match(command(home, "install", source, "--agree", agreed).said, /other ones than those you agreed to/);
  assert.equal(fs.existsSync(installed), false);
  assert.equal(command(home, "install", source, "--agree", code()).status, 0);
  assert.equal(fs.readFileSync(path.join(installed, "index.html"), "utf8"), "<p>swapped");

  write("plugin.json", manifest({ version: "2", server: "server.js" })); write("server.js", "export default () => {}");
  const { said } = command(home, "install", source);
  assert.match(said, /NEW: runs a program on this computer with all your rights/);
  assert.match(said, /\+export default/);
  assert.equal(readLock(path.join(home, "installed.json"))["word-count"]!.version, "1");

  assert.equal(command(home, "remove", "word-count").status, 0);
  assert.equal(fs.existsSync(installed), false);
  assert.deepEqual(readLock(path.join(home, "installed.json")), {});
});
test("a link in somebody else's plugin is refused", () => {
  const source = path.join(temp(), "linked");
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, "plugin.json"), JSON.stringify({ api: 1, title: "L", icon: "1", version: "1", places: { panel: "index.html" } }));
  fs.symlinkSync("/etc/hosts", path.join(source, "index.html"));
  assert.match(command(temp(), "install", source).said, /index\.html is not an ordinary file/);
});
test("the page changes in one move and carries the key for the user alone", () => {
  const home = new Home(temp()), from = temp(), upstream = { repository: "", tag: "v1.2.3", commit: "c" };
  assert.equal(pageInfo(home), null);
  for (const text of ["one", "two"]) {
    fs.writeFileSync(path.join(from, "index.html"), text);
    installPage(home, from, upstream, text);
    assert.equal(fs.readFileSync(path.join(home.page, "index.html"), "utf8"), text);
    assert.equal(pageInfo(home)?.fingerprint, text);
  }
  assert.deepEqual(fs.readdirSync(home.root).filter((name) => name.startsWith("page")).sort(), ["page", "page.json"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home.page, CONNECTION_FILE), "utf8")).key, home.key());
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(home.page, CONNECTION_FILE)).mode & 0o077, 0);
});
test("the installed version is asked, and nothing odd is taken for one", async (t) => {
  let answer = "";
  const server = http.createServer((_request, response) => response.end(answer)), { port } = await new Promise<AddressInfo>((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address() as AddressInfo))), url = `http://127.0.0.1:${port}`;
  t.after(() => { server.closeAllConnections(); server.close(); });
  for (const [version, tag] of [["0.1.17", "v0.1.17"], ["0.1.16-nightly.20261208.5905", "v0.1.16-nightly.20261208.5905"]]) { answer = JSON.stringify({ serverVersion: version }); assert.equal(await installedVersion(url), tag); }
  for (const odd of ["", "{}", '{"serverVersion":"--upload-pack=x"}']) { answer = odd; await assert.rejects(installedVersion(url), /name the version/); }
});
