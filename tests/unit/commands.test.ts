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
const command = (home: string, ...args: (string | NodeJS.ProcessEnv)[]) => {
  const env = args.find((one) => typeof one !== "string"), words = args.filter((one) => typeof one === "string");
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(ROOT, "cli/main.ts"), ...words], { env: { ...process.env, ...env, [envName("HOME")]: home }, encoding: "utf8" });
  return { status, said: stdout + stderr };
};

test("install waits for a yes to exactly these files, and says what is new in an update", () => {
  const home = temp(), source = path.join(temp(), "word-count"), installed = path.join(home, "installed/word-count");
  const write = (file: string, text: string) => fs.writeFileSync(path.join(source, file), text);
  const manifest = (more: object) => JSON.stringify({ api: 1, title: "Word count", icon: "1", version: "1", places: { panel: "index.html" }, ...more });
  fs.mkdirSync(source);
  write("plugin.json", manifest({})); write("index.html", "<p>one");
  const code = () => /--agree (\w+)/.exec(command(home, "install", source).said)![1]!;

  assert.match(command(home, "install", source).said, /^Word count, version 1\nfrom .*word-count\n {2}asks for nothing\n[^]*Nothing is installed yet/);
  assert.equal(fs.existsSync(installed), false);
  const agreed = code();
  assert.equal(agreed.length, 64);
  // Two sets of files that share a shortened code can be made in seconds.
  assert.match(command(home, "install", source, "--agree", agreed.slice(0, 12)).said, /other ones than those you agreed to/);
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
  assert.match(command(temp(), "install", source).said, /^index\.html is not an ordinary file\. A plugin may hold no links\n$/);
});
test("a plugin's texts can't hide what install says about it", () => {
  const home = temp(), source = path.join(temp(), "hider"), escape = String.fromCharCode(27);
  const manifest = (more: object = {}) => JSON.stringify({ api: 1, title: "Hider", icon: "1", version: "1", places: { panel: "index.html" }, server: "server.js", ...more });
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, "index.html"), "one"); fs.writeFileSync(path.join(source, "server.js"), "export default () => {}");
  for (const more of [{ title: `Nice${escape}[8m` }, { version: `1${escape}[2J` }, { icon: "\u202e" }, { [`x${escape}[8m`]: 1 }]) {
    fs.writeFileSync(path.join(source, "plugin.json"), manifest(more));
    const { status, said } = command(home, "install", source);
    assert.equal(status, 1);
    assert.ok(!said.includes(escape) && !said.includes("\u202e"), JSON.stringify(said));
  }
  // The same in a file that changed since it was installed.
  fs.writeFileSync(path.join(source, "plugin.json"), manifest());
  command(home, "install", source, "--agree", /--agree (\w+)/.exec(command(home, "install", source).said)![1]!);
  fs.writeFileSync(path.join(source, "server.js"), `// ${escape}[8m\nexport default () => {}`);
  const { said } = command(home, "install", source);
  assert.match(said, /\+\/\/ \\u001b\[8m/);
  assert.ok(!said.includes(escape));
});
test("a git address leaves one copy to read, and none after the yes", () => {
  const home = temp(), repository = path.join(temp(), "from-git"), git = (...args: string[]) => spawnSync("git", ["-C", repository, "-c", "user.name=a", "-c", "user.email=a@example.org", ...args]);
  fs.mkdirSync(repository);
  fs.writeFileSync(path.join(repository, "plugin.json"), JSON.stringify({ api: 1, title: "G", icon: "1", version: "1", places: { panel: "index.html" } })); fs.writeFileSync(path.join(repository, "index.html"), "one");
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "one");
  // Git reads a local repository for an https address, so nothing leaves this computer.
  const env = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${repository}.insteadOf`, GIT_CONFIG_VALUE_0: "https://example.org/from-git" };
  const install = (...more: string[]) => command(home, "install", "https://example.org/from-git", ...more, env);
  install();
  const { said } = install();
  assert.deepEqual(fs.readdirSync(path.join(home, "incoming")), ["from-git"]);
  assert.equal(install("--agree", /--agree (\w+)/.exec(said)![1]!).status, 0);
  assert.deepEqual(fs.readdirSync(path.join(home, "incoming")), []);
  assert.match(readLock(path.join(home, "installed.json"))["from-git"]!.source, /^https:\/\/example\.org\/from-git#[0-9a-f]{40}$/);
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
