/** The commands that write into the user's folder. */
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { build, Drift } from "../../cli/build.ts";
import { installPage, pageInfo, waitsUntil } from "../../cli/install-page.ts";
import { fingerprint } from "../../cli/pages.ts";
import { freePort, PHONE_PORT } from "../../cli/ports.ts";
import { CACHE, ROOT, SIZE } from "../../cli/run.ts";
import { nextFor, renewalOf, stateOf } from "../../cli/state.ts";
import { runningT3 } from "../../cli/t3.ts";
import { cleanUp } from "../../cli/upstream.ts";
import { agree, decline, readAsks } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { readLock } from "../../hub/lock.ts";
import { CONNECTION_FILE, envName } from "../../shared/brand.ts";

const made: string[] = [];
const temp = () => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), "commands-")); made.push(folder); return folder; };
after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });
const command = (home: string, ...args: (string | NodeJS.ProcessEnv)[]) => {
  const env = args.find((one) => typeof one !== "string"), words = args.filter((one) => typeof one === "string");
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(ROOT, "cli/main.ts"), ...words], { env: { ...process.env, ...env, [envName("HOME")]: home }, encoding: "utf8" });
  return { status, said: stdout + stderr, out: stdout };
};

const manifest = (more: object = {}) => JSON.stringify({ api: 1, title: "Word count", icon: "1", version: "1", places: { panel: "index.html" }, ...more });
/** A mod's folder, and a repository around it. */
const source = (name: string, files: Record<string, string> = {}) => {
  const root = temp(), folder = path.join(root, name);
  const write = (file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), text); };
  for (const [file, text] of Object.entries({ "mod.json": manifest(), "index.html": "<p>one", ...files })) write(file, text);
  const git = (...args: string[]) => spawnSync("git", ["-C", root, "-c", "user.name=a", "-c", "user.email=a@example.org", ...args]);
  // Git reads a local repository for an https address, so nothing leaves this computer.
  const commit = () => { git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-qm", "one"); return { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${root}.insteadOf`, GIT_CONFIG_VALUE_0: "https://example.org/a/repo" }; };
  return { root, folder, write, commit };
};
const json = (home: string, ...args: (string | NodeJS.ProcessEnv)[]) => { const { status, out } = command(home, ...args, "--json"); return Object.assign(JSON.parse(out) as Record<string, any>, { status }); };

test("install only asks: no command says the user's yes, and the yes counts for the files that were shown", () => {
  const home = new Home(temp()), { folder, write } = source("word-count"), installed = path.join(home.installed, "word-count");
  const asked = json(home.root, "install", folder);
  assert.equal(asked.state, "waiting");
  assert.equal(asked.next.who, "user");
  assert.equal(asked.checksum.length, 64);
  for (const more of [["--agree", asked.checksum], ["--yes"]]) assert.equal(command(home.root, "install", folder, ...more).status, 1);
  assert.equal(fs.existsSync(installed), false);

  // Two sets of files that share a shortened code can be made in seconds.
  assert.throws(() => agree(home, "word-count", asked.checksum.slice(0, 12)), /other ones than those that were shown/);
  assert.throws(() => agree(home, "../own", asked.checksum), /doesn't wait/);
  write("index.html", "<p>changed after the question");
  agree(home, "word-count", asked.checksum);
  assert.equal(fs.readFileSync(path.join(installed, "index.html"), "utf8"), "<p>one");
  assert.deepEqual([fs.readdirSync(home.incoming), readAsks(home)], [[], {}]);

  json(home.root, "install", folder);
  fs.writeFileSync(path.join(home.incoming, "word-count/index.html"), "<p>swapped while it waited");
  assert.throws(() => agree(home, "word-count", readAsks(home)["word-count"]!.checksum), /other ones than those that were shown/);
  decline(home, "word-count");
  assert.deepEqual([fs.readdirSync(home.incoming), readAsks(home), readLock(home.lockFile)["word-count"]!.version], [[], {}, "1"]);
});
test("a yes that comes after other files were asked for installs neither", () => {
  const home = new Home(temp()), { folder, write } = source("word-count"), seen = json(home.root, "install", folder);
  assert.deepEqual(seen.rights, []);
  write("mod.json", manifest({ server: "server.js" })); write("server.js", "export default () => {}");
  const now = json(home.root, "install", folder);
  assert.notDeepEqual(now.rights, []);
  assert.throws(() => agree(home, "word-count", seen.checksum), /other ones than those that were shown/);
  assert.deepEqual([fs.readdirSync(home.installed), readLock(home.lockFile), readAsks(home)["word-count"]?.checksum], [[], {}, now.checksum]);
});
test("an update says what is new in it", () => {
  const home = new Home(temp()), { folder, write } = source("word-count");
  agree(home, "word-count", json(home.root, "install", folder).checksum);
  write("mod.json", manifest({ version: "2", server: "server.js" })); write("server.js", "export default () => {}");
  const { said } = command(home.root, "install", folder);
  assert.match(said, /NEW: runs a program on this computer with all your rights/);
  assert.match(said, /\+export default/);
  assert.equal(readLock(home.lockFile)["word-count"]!.version, "1");
  agree(home, "word-count", readAsks(home)["word-count"]!.checksum);
  assert.equal(readLock(home.lockFile)["word-count"]!.version, "2");
  assert.equal(json(home.root, "remove", "word-count").status, 0);
  assert.deepEqual([fs.readdirSync(home.installed), readLock(home.lockFile)], [[], {}]);
});
test("a mod of this project comes by its name, one in a repository by its folder", () => {
  const home = temp(), { commit } = source("mods/counter"), env = commit();
  assert.match(json(home, "install", "inbox").source, /mods\/inbox$/);
  // The template for new ones is none.
  assert.match(json(home, "install", "nobody").next, /^It has families, inbox, plan\./);
  const without = json(home, "install", "https://example.org/a/repo", env);
  assert.equal(without.status, 1);
  assert.match(without.next, /--folder mods\/counter/);
  for (const words of [["https://example.org/a/repo", "--folder", "mods/counter"], ["https://example.org/a/repo/tree/main/mods/counter"]]) {
    const asked = json(home, "install", ...words, env);
    assert.equal(asked.id, "counter");
    assert.match(asked.source, /^https:\/\/example\.org\/a\/repo#[0-9a-f]{40}, mods\/counter$/);
  }
  assert.deepEqual(fs.readdirSync(path.join(home, "incoming")).sort(), ["counter", "inbox"], "tries don't pile up, and the repository doesn't stay");
  for (const bad of ["../own", "/etc", "mods/../.."]) assert.equal(json(home, "install", "https://example.org/a/repo", "--folder", bad, env).status, 1);
});
test("a link in somebody else's mod is refused, also one that is the mod", () => {
  const { folder, root, commit } = source("linked"), outside = source("outside");
  fs.symlinkSync("/etc/hosts", path.join(folder, "hosts"));
  assert.match(json(temp(), "install", folder).problem, /hosts is not an ordinary file/);
  fs.symlinkSync(outside.folder, path.join(root, "away"));
  const env = commit();
  assert.match(json(temp(), "install", "https://example.org/a/repo", "--folder", "away", env).problem, /leads somewhere else/);
});
test("a mod's texts can't hide what install says about it", () => {
  const home = new Home(temp()), escape = String.fromCharCode(27), hider = (more: object = {}) => manifest({ title: "Hider", server: "server.js", ...more }), { folder, write } = source("hider", { "server.js": "export default () => {}" });
  for (const more of [{ title: `Nice${escape}[8m` }, { version: `1${escape}[2J` }, { icon: "\u202e" }, { [`x${escape}[8m`]: 1 }]) {
    write("mod.json", hider(more));
    const { status, said } = command(home.root, "install", folder);
    assert.equal(status, 1);
    assert.ok(!said.includes(escape) && !said.includes("\u202e"), JSON.stringify(said));
  }
  // The same in a file that changed since it was installed.
  write("mod.json", hider());
  agree(home, "hider", json(home.root, "install", folder).checksum);
  write("server.js", `// ${escape}[8m\nexport default () => {}`);
  const { said } = command(home.root, "install", folder);
  assert.match(said, /\+\/\/ \\u001b\[8m/);
  assert.ok(!said.includes(escape));
});
test("with --json stdout is one value, also when something goes wrong, and says what to do", () => {
  const nobody = path.join(temp(), "new-here");
  for (const look of [["status"], ["list"], ["check", "nobody"], ["remove", "nobody"], ["service", "install"]]) assert.ok("ok" in json(nobody, ...look));
  assert.equal(fs.existsSync(nobody), false, "who only looks leaves no folder behind");
  const home = temp();
  const status = json(home, "status");
  assert.equal(status.status, 0);
  assert.deepEqual([status.ok, status.page.madeFor, status.hub.runs, status.window], [false, null, false, false]);
  assert.ok(status.next.what && ["agent", "user"].includes(status.next.who));
  // A port of its own: on the usual one the hub of whoever runs this may answer.
  fs.writeFileSync(path.join(home, "config.json"), JSON.stringify({ port: 4499 }));
  const plan = json(home, "service", "install");
  if (status.hub.canLast) {
    assert.deepEqual([plan.status, plan.wantsYes, plan.next.who], [1, true, "user"]);
    for (const file of Object.keys(plan.files)) assert.equal(fs.existsSync(file), false, "nothing is written without the yes");
  } else assert.ok(plan.problem && plan.next, "a computer that can't do it hears another way");
  // `service install` runs `update`, and both have an answer.
  const two = `import { answer, finish, speakJson } from ${JSON.stringify(path.join(ROOT, "cli/run.ts"))}; speakJson(); answer({ ok: true, first: 1 }); answer({ ok: true, last: 2 }); finish();`;
  assert.deepEqual(JSON.parse(spawnSync(process.execPath, ["--input-type=module", "-e", two], { encoding: "utf8" }).stdout), { ok: true, last: 2 });
  assert.match(json(home, "check", "nobody").next, /one of/);
  assert.equal(json(home, "new", "hello").status, 0);
  const notes = path.join(home, "AGENTS.md");
  assert.match(fs.readFileSync(notes, "utf8"), /status --json/);
  fs.writeFileSync(notes, "my own");
  assert.equal(json(home, "new", "hello-again").status, 0);
  assert.equal(fs.readFileSync(notes, "utf8"), "my own");
});
test("whatever pnpm and npm fetch stays in the project's folder", () => {
  // Stands in for the user's own pnpm and says where it was told to put things.
  const bin = temp(), user = temp();
  fs.writeFileSync(path.join(bin, "pnpm"), `#!${process.execPath}\nif (process.argv.includes("--version")) console.log("12.9.0"); else console.log(JSON.stringify({ args: process.argv.slice(2), env: process.env }));\n`, { mode: 0o755 });
  const { stdout } = spawnSync(process.execPath, ["--input-type=module", "-e", `import { pnpm } from ${JSON.stringify(path.join(ROOT, "cli/run.ts"))}; console.log((await pnpm(["install"])).output);`], { env: { PATH: `${bin}:${process.env.PATH}`, HOME: user, PNPM_HOME: path.join(user, "pnpm") }, encoding: "utf8" });
  const { args, env } = JSON.parse(stdout) as { args: string[]; env: Record<string, string> }, store = args.find((one) => one.startsWith("--config.store-dir="))?.split("=")[1] ?? "";
  for (const [name, at] of [["store", store], ...["npm_config_cache", "PNPM_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"].map((name) => [name, env[name] ?? ""] as const)] as const) assert.ok(at.startsWith(CACHE + path.sep), `${name}: ${at}`);
  assert.equal(args.at(-1), "install");
});
test("an old copy of T3 Code that can't be removed is no reason not to update", async () => {
  const folder = temp(), ready = path.join(folder, "old.ready"), longAgo = new Date(Date.now() - 2 * 86_400_000);
  // Git knows nothing of this one.
  fs.mkdirSync(path.join(folder, "old"));
  fs.writeFileSync(ready, "");
  fs.utimesSync(ready, longAgo, longAgo);
  await cleanUp([], folder);
});
test("every command explains itself, and a word it doesn't know is answered with that", () => {
  const home = path.join(temp(), "new-here"), { said } = command(home, "help"), names = [...said.matchAll(/^ {2}([a-z-]+) /gm)].map(([, name]) => name!);
  assert.ok(names.length > 8);
  for (const name of names) {
    const { status, said } = command(home, name, "--help");
    assert.deepEqual([status, said.startsWith(`node cli/main.ts ${name}`)], [0, true], said);
  }
  const wrong = command(home, "service", "remove", "--all");
  assert.equal(wrong.status, 1);
  assert.match(wrong.said, /Unknown option '--all'[^]*Next: node cli\/main\.ts service --help/);
  assert.ok(!wrong.said.includes("    at "), wrong.said);
  assert.equal(fs.existsSync(home), false);
});
test("status tells a hub that is off from a setup that never was", async (t) => {
  const home = new Home(temp()), from = temp(), server = http.createServer((_request, response) => response.end(JSON.stringify({ serverVersion: "1.2.3", capabilities: { serverSelfUpdate: "desktop-managed" } })));
  const { port } = await new Promise<AddressInfo>((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address() as AddressInfo)));
  t.after(() => { server.closeAllConnections(); server.close(); });
  fs.writeFileSync(path.join(home.root, "config.json"), JSON.stringify({ port: 4498, t3: `http://127.0.0.1:${port}` }));
  // Not the command: it would hold this process, which plays T3 Code, still.
  const next = async () => (await stateOf(home)).next!;
  const { canLast } = (await stateOf(home)).hub;
  if (!canLast) return t.skip("nothing here can keep a hub running");
  assert.match((await next()).what, /^Set it up/);
  fs.writeFileSync(path.join(from, "index.html"), "a page");
  installPage(home, from, { repository: "", tag: "v1.2.3", commit: "c" }, { fingerprint: "x" });
  assert.match((await next()).what, /^The hub is off/);
  assert.equal((await next()).command, "node cli/main.ts service install");
  // Its files are there, nothing runs. (Writing real ones would leave this computer with a login item if this stopped here.)
  const state = await stateOf(home), stopped = nextFor({ ...state, hub: { ...state.hub, isSetUp: true, problems: ["hub is off. Its log, x:\n"] } }, home)!;
  assert.match(stopped.what, /^The hub is off.*starts it again/s);
  assert.equal(stopped.command, "node cli/main.ts service install --yes");
});
test("a port that is taken comes first, with one that is free", async (t) => {
  const listen = (server: net.Server, port: number, host: string) => new Promise<number>((resolve, reject) => { t.after(() => server.close()); server.once("error", reject).listen(port, host, () => resolve((server.address() as AddressInfo).port)); });
  // Plays T3 Code and, on another port, the program that was here before us. Next to that one: a program on every address, and the page for a phone.
  const other = await listen(http.createServer((_request, response) => response.end(JSON.stringify({ serverVersion: "1.2.3", capabilities: { serverSelfUpdate: "desktop-managed" } }))), 0, "127.0.0.1");
  await listen(net.createServer(), other + 1, "0.0.0.0").catch(() => {});
  const home = new Home(temp()), config = { port: other, web: { port: other + 2, address: "https://a.example.org" }, t3: `http://127.0.0.1:${other}` };
  fs.writeFileSync(home.configFile, JSON.stringify(config));
  const free = Number(/Write "port": (\d+)/.exec((await stateOf(home)).next!.what)?.[1]);
  assert.ok(free > 0 && ![other, other + 1, other + 2].includes(free), `${free} for ${other}`);
  // Or somebody else was faster. Taken it is.
  await listen(net.createServer(), free, "127.0.0.1").catch(() => {});

  const state = await stateOf(home), next = state.next!;
  assert.match(next.what, new RegExp(`^Another program answers on port ${other}, so the hub can't have it\\. Write "port": \\d+, which is free now, into .*config\\.json and keep what else is in it\\. Then ask for the status again`));
  assert.deepEqual([next.who, next.command, state.hub.freePort === free], ["agent", undefined, false], "that one was taken meanwhile");
  // Not `command`: it would hold this process, which plays the others, still.
  const { stdout } = await new Promise<{ stdout: string }>((resolve) => execFile(process.execPath, [path.join(ROOT, "cli/main.ts"), "service", "install", "--json"], { env: { ...process.env, [envName("HOME")]: home.root } }, (_error, stdout) => resolve({ stdout })));
  const said = JSON.parse(stdout) as { problem: string; next: string };
  if (state.hub.canLast) assert.deepEqual([said.problem, said.next.replace(/\d+, which/, "N, which")], [`Another program answers on port ${other}`, `Write "port": N, which is free now, into ${home.configFile} and keep what else is in it. Then repeat this`]);

  // A page that is built has the old port in it.
  const from = temp();
  fs.writeFileSync(path.join(from, "index.html"), "a page");
  installPage(home, from, { repository: "", tag: "v1.2.3", commit: "c" }, { fingerprint: "x" });
  assert.match((await stateOf(home)).next!.what, /Then tell the page with node cli\/main\.ts update --again, and ask/);
});
test("the port that the docs give to a phone's page is never given to the hub", async () => {
  assert.match(fs.readFileSync(path.join(ROOT, "docs/running.md"), "utf8"), new RegExp(`"web": \\{ "port": ${PHONE_PORT},`));
  assert.ok((await freePort({ port: PHONE_PORT - 1, web: null })) > PHONE_PORT);
});
const HOUR = 3_600_000, A = "v0.1.18-nightly.20300101.1", B = "v0.1.18-nightly.20300101.2";
/** A user folder with a page that was made some hours ago. */
const withPage = (tag: string, hours: number, made = fingerprint("c")) => {
  const home = new Home(temp()), from = temp();
  fs.writeFileSync(path.join(from, "index.html"), "a page");
  installPage(home, from, { repository: "", tag, commit: "c" }, { fingerprint: made });
  fs.writeFileSync(home.pageInfo, JSON.stringify({ ...pageInfo(home), builtAt: new Date(Date.now() - hours * HOUR).toISOString() }));
  return home;
};
test("on a nightly the page renews itself once a day at most, and at once for whoever asks", () => {
  // Nothing is reached there, so a run that goes on says so.
  const nowhere = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${path.join(temp(), "nothing")}/.insteadOf`, GIT_CONFIG_VALUE_0: "https://" };
  const goesOn = (home: Home, version: string, ...more: string[]) => { const { status, said } = command(home.root, "update", "--t3", version, ...more, nowhere); assert.equal(status === 0, said === "", said); return status !== 0; };
  assert.equal(goesOn(withPage(A, 23), B, "--by-timer"), false);
  assert.equal(goesOn(withPage(A, 25), B, "--by-timer"), true);
  assert.equal(goesOn(withPage(A, 1), B), true);
  // A release comes at once, and so does the page of a repaired project.
  assert.equal(goesOn(withPage(A, 1), "v0.1.18", "--by-timer"), true);
  assert.equal(goesOn(withPage(A, 1, "an older state of this project"), B, "--by-timer"), true);
});
test("status calls a page that waits for its day no fault, and names the time and the command", async () => {
  const home = withPage(A, 1), made = pageInfo(home), renewal = renewalOf(made, B, true, false)!;
  assert.match(renewal.what, new RegExp(`Made for ${A}, an earlier nightly than the ${B} that runs. That is no fault`));
  assert.equal(Date.parse(renewal.at), Date.parse(made!.builtAt) + 24 * HOUR);
  assert.equal(renewal.command, "node cli/main.ts update");
  // Nobody renews it by itself, or not anymore: then it is a task.
  assert.equal(renewalOf(made, B, false, false), null);
  assert.equal(renewalOf(made, B, true, true), null);
  assert.equal(renewalOf(made, A, true, false), null);
  assert.equal(waitsUntil(null, B), null);
  const state = await stateOf(home), ready = { ...state, computer: { ...state.computer, supported: true, git: true }, t3: { version: B, address: "", isDesktopApp: true, isChecked: false }, hub: { runs: true, isSetUp: true, byItself: true, canLast: true, problems: [], freePort: null }, window: true, mods: [], waiting: [] };
  const next = (page: Partial<typeof state.page>) => nextFor({ ...ready, page: { ...state.page, fits: false, failed: null, renewal, ...page } }, home);
  assert.equal(next({}), null);
  assert.match(next({ renewal: null })!.what, /^Build the page for this version/);
  assert.match(next({ renewal: null, failed: "update-failed.md" })!.what, /doesn't fit.*stays/);
});
test("a build that fails is a reason to keep, so the next hour doesn't try the same again", async () => {
  const checkout = temp(), bin = path.join(checkout, "apps/web/node_modules/.bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "vp"), "#!/bin/sh\necho boom; exit 1\n", { mode: 0o755 });
  await assert.rejects(build(checkout, path.join(temp(), "page"), { plain: true }), (error) => error instanceof Drift && /boom/.test(error.message));
});
test("the page changes in one move and carries the key for the user alone", () => {
  const home = new Home(temp()), from = temp(), upstream = { repository: "", tag: "v1.2.3", commit: "c" };
  assert.equal(pageInfo(home), null);
  for (const text of ["one", "two"]) {
    fs.writeFileSync(path.join(from, "index.html"), text);
    installPage(home, from, upstream, { fingerprint: text });
    assert.equal(fs.readFileSync(path.join(home.page, "index.html"), "utf8"), text);
    assert.equal(pageInfo(home)?.fingerprint, text);
  }
  assert.deepEqual(fs.readdirSync(home.root).filter((name) => name.startsWith("page")).sort(), ["page", "page.json"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home.page, CONNECTION_FILE), "utf8")).key, home.key());
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(home.page, CONNECTION_FILE)).mode & 0o077, 0);
});
test("the installed version is asked, and nothing odd is taken for one", async (t) => {
  let answer = "";
  const server = http.createServer((_request, response) => response.end(answer)), { port } = await new Promise<AddressInfo>((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address() as AddressInfo))), home = new Home(temp());
  t.after(() => { server.closeAllConnections(); server.close(); });
  fs.writeFileSync(path.join(home.root, "config.json"), JSON.stringify({ t3: `http://127.0.0.1:${port}` }));
  for (const [version, tag] of [["0.1.17", "v0.1.17"], ["0.1.16-nightly.20261208.5905", "v0.1.16-nightly.20261208.5905"]]) { answer = JSON.stringify({ serverVersion: version }); assert.deepEqual([(await runningT3(home))?.version, (await runningT3(home))?.isApp], [tag, false]); }
  answer = JSON.stringify({ serverVersion: "0.1.17", capabilities: { serverSelfUpdate: "desktop-managed" } });
  assert.equal((await runningT3(home))?.isApp, true);
  for (const odd of ["", "{}", '{"serverVersion":"--upload-pack=x"}']) { answer = odd; assert.equal(await runningT3(home), null); }
});
test("the user is asked for the same sizes everywhere", () => {
  const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8"), sizes = (text: string) => [...new Set([...text.matchAll(/about (\d[\d.]* GB)/g)].map(([, size]) => size!))].sort();
  assert.deepEqual(sizes(read("docs/for-agents.md")), [SIZE.fetched, SIZE.kept].sort());
  assert.deepEqual(sizes(read("README.md")), [SIZE.kept]);
  const home = temp();
  fs.writeFileSync(path.join(home, "config.json"), JSON.stringify({ port: 9 }));
  const { out, said } = command(home, "service", "install", "--json");
  // Where nothing can keep a program running, it doesn't get that far.
  if (/no session of this user/.test(said)) return;
  assert.match(out, /wantsYes/);
  assert.deepEqual(sizes(said.replace(out, "")), [SIZE.fetched, SIZE.kept].sort());
  assert.deepEqual(sizes(out), [SIZE.fetched, SIZE.kept].sort());
});
