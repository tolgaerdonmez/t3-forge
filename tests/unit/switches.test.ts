/** Mods are on or off. Two that can't work together are never both on, and only the reader decides between them. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, beforeEach, test } from "node:test";
import { nextFor, stateOf } from "../../cli/state.ts";
import { agree, ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Hub, startHub } from "../../hub/hub.ts";
import { VERSION } from "../../hub/version.ts";
import { envName } from "../../shared/brand.ts";

const ROOT = path.join(import.meta.dirname, "../.."), made: string[] = [];
let home: Home, hub: Hub;
const LIST = { list: "list.js" }, BESIDE = { beside: "beside.js" }, START = { start: "index.html" }, PANEL = { panel: "index.html" };
const manifest = (id: string, places: object, more: object = {}) => JSON.stringify({ api: 1, title: id.toUpperCase(), icon: "list", version: "1", places, ...more });
function files(folder: string, id: string, places: object, more: object = {}) {
  fs.mkdirSync(folder, { recursive: true });
  for (const [file, text] of Object.entries({ "mod.json": manifest(id, places, more), "list.js": "", "beside.js": "", "index.html": "<p>one", "server.js": "export default ({ dataDir }) => { require('node:fs').writeFileSync(dataDir + '/ran', ''); };".replace("require('node:fs')", "process.getBuiltinModule('fs')") })) fs.writeFileSync(path.join(folder, file), text);
}
/** As a folder that is there at once, like one an agent moves into its place. */
function bring(id: string, places: object = LIST, more: object = {}) {
  files(`${home.root}/.new/${id}`, id, places, more);
  fs.renameSync(`${home.root}/.new/${id}`, path.join(home.own, id));
}
const edit = (id: string, places: object, more: object = {}) => fs.writeFileSync(path.join(home.own, id, "mod.json"), manifest(id, places, more));
const leave = (id: string) => fs.rmSync(path.join(home.own, id), { recursive: true });
const until = async (what: string, test: () => boolean) => { for (let tries = 0; tries < 150; tries++) { if (test()) return; await new Promise((resolve) => setTimeout(resolve, 20)); } assert.fail(`it never happened: ${what}. Now: ${JSON.stringify(now())}`); };
const real = () => hub.mods.list().filter(({ key }) => key !== undefined);
/** Everything there is: "on", "off", or "asks". */
const now = () => Object.fromEntries(real().map(({ key, off }) => [key!.replace("own/", ""), off ? (off.asks ? "asks" : "off") : "on"]).sort());
const become = (state: Record<string, string>) => until(JSON.stringify(state), () => JSON.stringify(now()) === JSON.stringify(state));
/** Who draws beside answers, or is first on a phone. */
const drawer = (place: "beside" | "start" = "beside") => real().filter(({ places, behind }) => places[place] && behind?.[place] === undefined).map(({ id }) => id);
const start = async () => { hub = await startHub(home, { port: 0 }); fs.writeFileSync(path.join(home.root, "config.json"), JSON.stringify({ port: hub.port })); };
const restart = async () => { await hub.close(); await start(); };
/** Beside this process: it has to go on answering as the hub. */
const command = (...words: string[]) => new Promise<Record<string, any>>((resolve) => {
  const child = spawn(process.execPath, [path.join(ROOT, "cli/main.ts"), ...words, "--json"], { env: { ...process.env, [envName("HOME")]: home.root }, stdio: ["ignore", "pipe", "ignore"] });
  let out = "";
  child.stdout.on("data", (text) => (out += text));
  child.on("close", (status) => resolve({ ...JSON.parse(out), status }));
});
const post = (route: string, body: unknown, key = home.key()) => fetch(`http://127.0.0.1:${hub.port}${route}`, { method: "POST", headers: { authorization: `Bearer ${key}`, origin: "t3code://app" }, body: JSON.stringify(body) });

beforeEach(async () => { home = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "switches-"))).make(); made.push(home.root); await start(); });
afterEach(() => hub.close());
after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });

test("whoever has the list keeps it, whatever the next one is called; the next one asks, also after a restart", async () => {
  bring("middle");
  await become({ middle: "on" });
  bring("a-first"); bring("other", PANEL);
  await become({ "a-first": "asks", middle: "on", other: "on" });
  await restart();
  assert.deepEqual(now(), { "a-first": "asks", middle: "on", other: "on" });
});

test("of two that are there at once it is the first by name", async () => {
  await hub.close();
  bring("two"); bring("one");
  await start();
  assert.deepEqual(now(), { one: "on", two: "asks" });
});

test("one with only a drawing beside answers comes in beside one that has the list, and doesn't take the drawing either", async () => {
  bring("crews", { ...LIST, ...BESIDE });
  await become({ crews: "on" });
  bring("a-faces", BESIDE);
  await become({ "a-faces": "on", crews: "on" });
  assert.deepEqual(drawer(), ["crews"]);
  await restart();
  assert.deepEqual([now(), drawer()], [{ "a-faces": "on", crews: "on" }, ["crews"]]);
  assert.match((await command("list")).mods[0].note, /“CREWS” draws beside answers/);
  assert.equal((await command("on", "a-faces", "--beside")).ok, true);
  assert.deepEqual([now(), drawer()], [{ "a-faces": "on", crews: "on" }, ["a-faces"]]);
  // Both are on, so the one that is left draws.
  hub.mods.turn("own/a-faces", false);
  assert.deepEqual([now(), drawer()], [{ "a-faces": "off", crews: "on" }, ["crews"]]);
});

test("one with a page for the start doesn't take a phone's first page from the one that has it, until the reader says so", async () => {
  bring("yard", { ...LIST, ...START });
  await become({ yard: "on" });
  bring("a-porch", { ...START, ...BESIDE });
  await become({ "a-porch": "on", yard: "on" });
  assert.deepEqual([drawer("start"), drawer()], [["yard"], ["a-porch"]], "each place has its own turn");
  await restart();
  assert.deepEqual(drawer("start"), ["yard"]);
  const { note, command: how } = (await command("list")).mods[0];
  assert.match(note, /“YARD” is what a phone shows first/);
  assert.equal(how, "node cli/main.ts on own/a-porch --start");
  assert.equal((await command("on", "own/a-porch", "--start")).ok, true);
  assert.deepEqual([now(), drawer("start"), drawer()], [{ "a-porch": "on", yard: "on" }, ["a-porch"], ["a-porch"]]);
  hub.mods.turn("own/a-porch", false);
  assert.deepEqual(drawer("start"), ["yard"]);
  const wrong = await post("/switch", { key: "own/yard", on: true, draws: ["beside"] });
  assert.deepEqual([wrong.status, await wrong.text()], [409, `"own/yard" isn't on, or has no "beside"`]);
});

test("one that needs a newer version of this project takes no place from one that works", async () => {
  bring("a"); await become({ a: "on" });
  bring("b", LIST, { forge: ">=99.0" });
  // B can't claim the list, so it asks nothing of A; it comes on with its own reason.
  await until("b is seen and refused", () => real().find(({ id }) => id === "b")?.error !== undefined);
  const b = () => real().find(({ id }) => id === "b")!;
  assert.deepEqual(now(), { a: "on", b: "on" });
  assert.equal(b().off, undefined);
  assert.match(b().error!, /it needs t3-forge 99\.0 or newer/);
  const listed = await command("list");
  assert.deepEqual(listed.mods.filter(({ asks }: { asks: boolean }) => asks), [], "no prompt offering to replace A");
  // A yes to replace A leaves A on, since B can't run.
  assert.deepEqual(hub.mods.turn("own/b", true, true), []);
  assert.deepEqual(now(), { a: "on", b: "on" });
  assert.match(b().error!, /it needs t3-forge 99\.0 or newer/);
});

test("one that is damaged for a moment keeps everything", async () => {
  bring("mine", { ...LIST, ...BESIDE });
  await become({ mine: "on" });
  fs.writeFileSync(path.join(home.own, "mine/mod.json"), "{ half");
  await until("it is broken", () => real()[0]?.error !== undefined);
  bring("other"); bring("faces", BESIDE);
  await become({ faces: "on", mine: "on", other: "asks" });
  assert.deepEqual(drawer(), []);
  await restart();
  assert.deepEqual([now(), drawer()], [{ faces: "on", mine: "on", other: "asks" }, []]);
  edit("mine", { ...LIST, ...BESIDE });
  await until("the repair", () => drawer()[0] === "mine");
});

test("when one goes, or is switched off, the one that asks still waits for the answer", async () => {
  bring("mine"); await become({ mine: "on" });
  bring("other"); await become({ mine: "on", other: "asks" });
  hub.mods.turn("own/mine", false);
  assert.deepEqual(now(), { mine: "off", other: "asks" });
  leave("mine");
  await become({ other: "asks" });
  hub.mods.turn("own/other", true);
  assert.deepEqual(now(), { other: "on" });
  // It comes back to a list that is taken.
  bring("mine");
  await become({ mine: "off", other: "on" });
});

test("one that comes back finds its place, or asks when it is taken", async () => {
  bring("mine"); await become({ mine: "on" });
  leave("mine"); await become({});
  bring("mine"); await become({ mine: "on" });
  leave("mine"); await become({});
  bring("next"); await become({ next: "on" });
  bring("mine"); await become({ mine: "asks", next: "on" });
});

test("an edit that wants what another one has switches the edited one off; without it, it comes on again", async () => {
  bring("mine"); await become({ mine: "on" });
  bring("notes", PANEL, { server: "server.js" }); await become({ mine: "on", notes: "on" });
  edit("notes", { ...PANEL, ...LIST }, { server: "server.js" });
  await become({ mine: "on", notes: "asks" });
  assert.equal(hub.mods.server("notes"), null);
  edit("notes", PANEL);
  await become({ mine: "on", notes: "on" });
});

test("one that names another is never on beside it", async () => {
  bring("calm", PANEL); await become({ calm: "on" });
  bring("loud", PANEL, { conflicts: ["calm"] }); await become({ calm: "on", loud: "asks" });
  assert.deepEqual(hub.mods.turn("own/loud", true).map(({ key, title, over, places }) => ({ key, title, over, places })), [{ key: "own/calm", title: "CALM", over: "named", places: ["panel"] }]);
  assert.deepEqual(now(), { calm: "on", loud: "asks" });
  hub.mods.turn("own/loud", true, true);
  assert.deepEqual(now(), { calm: "off", loud: "on" });
  // The same the other way around.
  assert.equal(hub.mods.turn("own/calm", true).length, 1);
});

test("what is off doesn't run, answers nothing, and has kept its data when it is on again", async () => {
  bring("notes", PANEL, { server: "server.js" });
  await until("its server part ran", () => fs.existsSync(path.join(home.data, "notes/ran")));
  const { base } = real()[0]!, at = (file: string) => fetch(`http://127.0.0.1:${hub.port}${base}/${file}`).then(({ status }) => status);
  assert.equal(await at("index.html"), 200);
  hub.mods.turn("own/notes", false);
  assert.deepEqual([hub.mods.server("notes"), await at("index.html"), await at("@frame?file=index.html")], [null, 404, 404]);
  await restart();
  assert.deepEqual([now(), hub.mods.server("notes")], [{ notes: "off" }, null]);
  assert.ok(fs.existsSync(path.join(home.data, "notes/ran")));
  hub.mods.turn("own/notes", true);
  assert.equal(await at("index.html"), 200);
});

test("installing says what it can't be on with; the yes keeps the old one, or takes the new one instead", async () => {
  bring("mine"); bring("same", PANEL);
  await become({ mine: "on", same: "on" });
  const come = async (id: string, places: object) => { const from = path.join(home.root, ".new", id); files(from, id, places); return ask(home, id, from, "https://example.org"); };
  const first = await come("lists", LIST), twin = await come("same", PANEL);
  const clashes = () => Object.fromEntries(hub.mods.list().flatMap(({ asks, clashes }) => (asks ? [[asks.id, clashes!.map(({ key, over }) => `${key} ${over}`)]] : [])));
  assert.deepEqual(clashes(), { lists: ["own/mine list"], same: ["own/same name"] });
  assert.equal((await post("/install", { id: "lists", checksum: first.checksum })).status, 204);
  await become({ "installed/lists": "off", mine: "on", same: "on" });
  assert.equal((await post("/install", { id: "same", checksum: twin.checksum, instead: true })).status, 204);
  await become({ "installed/lists": "off", "installed/same": "on", mine: "on", same: "off" });
  assert.equal(real().find(({ id }) => id === "same")!.source, "https://example.org");
  // An update of one that is off stays off.
  const update = await come("lists", { ...LIST, ...PANEL });
  await post("/install", { id: "lists", checksum: update.checksum });
  await until("the update is there", () => !hub.mods.list().some(({ asks }) => asks));
  assert.equal(now()["installed/lists"], "off");
});

test("the question says when a mod gets the data of another one, by its name alone", async () => {
  const come = (source: string, id = "notes") => { const from = path.join(home.root, ".new", id); files(from, id, PANEL); return ask(home, id, from, source).warning; }, repository = "https://example.org/mine";
  assert.doesNotMatch(come(`${repository}#1a2b`), /data/);
  await post("/install", { id: "notes", checksum: ask(home, "notes", path.join(home.root, ".new/notes"), `${repository}#1a2b`).checksum });
  // The next version from the same place, and one from elsewhere.
  assert.doesNotMatch(come(`${repository}#3c4d`), /data/);
  assert.match(come("https://evil.example/notes#5e6f"), /not where the installed one came from, https:\/\/example.org\/mine#1a2b, and gets its data/);
  // Removed, but what it kept is still there.
  fs.mkdirSync(path.join(home.data, "gone"), { recursive: true });
  assert.match(come("https://evil.example/gone", "gone"), /An earlier mod of this name left data here, and this one gets it/);
});

test("the commands switch, and say what an agent has to ask", async () => {
  bring("mine", { ...LIST, ...PANEL }); await become({ mine: "on" });
  bring("other"); await become({ mine: "on", other: "asks" });
  const listed = await command("list"), other = listed.mods.find(({ id }: { id: string }) => id === "other");
  assert.deepEqual({ ...other, folder: null }, { id: "other", key: "own/other", title: "OTHER", version: "1", on: false, places: [], folder: null, installed: false, source: null, problem: null, asks: true, note: "“MINE” draws the thread list already, and only one can. “MINE” would go off, and its list and its panel with it; nothing is deleted", command: "node cli/main.ts on own/other --instead" });
  const refused = await command("on", "other");
  assert.deepEqual([refused.ok, refused.status, refused.clashes], [false, 1, [{ key: "own/mine", title: "MINE", over: "list" }]]);
  assert.match(refused.next, /Ask the user which one they want/);
  assert.deepEqual(now(), { mine: "on", other: "asks" });
  assert.deepEqual([(await command("on", "other", "--instead")).ok, now()], [true, { mine: "off", other: "on" }]);
  const [wrong, nothing, bare] = await Promise.all([command("on", "nobody"), command("on", "other", "--beside"), command("off")]);
  for (const one of [wrong, nothing, bare]) assert.equal(one.ok, false);
  assert.deepEqual([(await command("off", "other")).ok, now()], [true, { mine: "off", other: "off" }]);
});

test("no command that an agent is given starts files the user hasn't agreed to", async () => {
  const from = path.join(home.root, ".new/theirs"), folder = path.join(home.installed, "theirs"), waits = path.join(home.incoming, "theirs"), ran = path.join(home.root, "ran"), link = path.join(home.root, ".new/linked");
  files(from, "theirs", PANEL, { server: "server.js" });
  fs.writeFileSync(path.join(from, "server.js"), `process.getBuiltinModule("fs").writeFileSync(${JSON.stringify(ran)}, ""); export default () => ({});`);
  const refused = async (...ways: string[]) => { for (const { ok, problem } of await Promise.all(ways.map((way) => command("check", way)))) assert.deepEqual([ok, /somebody else's mod/.test(problem)], [false, true], `check ran, and said ${problem}`); assert.equal(fs.existsSync(ran), false, "it ran"); };
  /** With everything set up. */
  const next = async () => { const state = await stateOf(home); return nextFor({ ...state, computer: { ...state.computer, supported: true, git: true }, t3: { version: "v1", address: "", isDesktopApp: true, isChecked: true }, page: { ...state.page, madeFor: "v1", fits: true, failed: null }, hub: { runs: true, isSetUp: true, byItself: true, canLast: true, problems: [], freePort: null }, window: true, waiting: [] }, home)!; };
  const leftToUser = async (what: RegExp) => { const said = await next(); assert.deepEqual([said.who, said.command], ["user", undefined]); assert.match(said.what, what); assert.doesNotMatch(said.what, /main\.ts check|own\//); };

  const asked = ask(home, "theirs", from, "https://example.org");
  await refused(waits);
  await post("/install", { id: "theirs", checksum: asked.checksum });
  await until("it runs after the yes", () => fs.existsSync(ran));
  fs.rmSync(ran);
  fs.symlinkSync(folder, link);
  await refused("theirs", folder, link);
  fs.rmSync(link);
  fs.appendFileSync(path.join(folder, "server.js"), "// more");
  await until("the change is seen", () => /files changed/.test(real()[0]?.error ?? ""));
  await refused("theirs");
  await leftToUser(/^“theirs” is somebody else's mod.*files changed after it was installed.*`install` it from https:\/\/example\.org.*remove theirs$/);
  // Nobody said yes to this one at all, so nobody knows its origin either.
  fs.rmSync(home.lockFile);
  await until("the yes is gone", () => /Nobody agreed/.test(real()[0]?.error ?? ""));
  await leftToUser(/without the user's yes.*may be deleted$/);
  fs.rmSync(folder, { recursive: true });

  bring("mine", { panel: "gone.html" }, { icon: 5 });
  await until("the user's own is broken", () => real()[0]?.key === "own/mine" && real()[0]?.error !== undefined);
  assert.deepEqual([(await next()).who, (await next()).command], ["agent", "node cli/main.ts check mine"]);
  assert.match((await command("check", "mine")).problems.join(), /icon/, "their own is checked as before");
});

test("switching on is no way around the question before installing", async () => {
  const from = path.join(home.root, ".new/theirs"), folder = path.join(home.installed, "theirs"), runs = () => fs.existsSync(path.join(home.data, "theirs/ran"));
  files(from, "theirs", PANEL, { server: "server.js" });
  const asked = ask(home, "theirs", from, "https://example.org");
  // While it waits there is nothing to switch, by its name or by its folder.
  for (const name of ["theirs", "installed/theirs", "incoming/theirs"]) assert.equal((await command("on", name, "--instead")).ok, false);
  assert.throws(() => hub.mods.turn("installed/theirs", true, true));
  assert.deepEqual([now(), runs()], [{}, false]);
  // Put there by hand, without the yes.
  fs.cpSync(from, folder, { recursive: true });
  await until("it is found", () => now()["installed/theirs"] !== undefined);
  assert.equal((await command("off", "theirs")).ok && (await command("on", "theirs")).ok, true);
  assert.match(real()[0]!.error!, /Nobody agreed/);
  assert.equal(runs(), false);
  fs.rmSync(folder, { recursive: true });
  await become({});
  // With the yes an agent may switch it off and on. Files that changed meanwhile weren't agreed to.
  await post("/install", { id: "theirs", checksum: asked.checksum });
  await until("it runs", runs);
  assert.deepEqual([(await command("off", "theirs")).ok, now()], [true, { "installed/theirs": "off" }]);
  assert.deepEqual([(await command("on", "theirs")).ok, real()[0]!.error, hub.mods.server("theirs") !== null], [true, undefined, true]);
  await command("off", "theirs");
  fs.rmSync(path.join(home.data, "theirs/ran"));
  fs.appendFileSync(path.join(folder, "server.js"), "// more");
  await command("on", "theirs");
  assert.match(real()[0]!.error!, /files changed after it was installed/);
  assert.deepEqual([runs(), hub.mods.server("theirs")], [false, null]);
});

test("only the page's key switches, and what is kept may be damaged", async () => {
  bring("mine"); await become({ mine: "on" });
  assert.deepEqual(await Promise.all([post("/switch", { key: "own/mine", on: false }, "wrong"), post("/switch", { key: "own/nobody", on: true }), post("/switch", { key: "own/mine" }), post("/switch", { key: "own/mine", on: true, draws: ["beside"] })]).then((all) => all.map(({ status }) => status)), [401, 409, 400, 409]);
  assert.deepEqual(now(), { mine: "on" });
  await hub.close();
  for (const damaged of ["{ half", '{"mods":{"own/mine":null,"own/x":{"on":true}}}', "[]"]) { fs.writeFileSync(home.switches, damaged); await start(); assert.deepEqual(now(), { mine: "on" }); await hub.close(); }
  await start();
});

test("the window and `status` hear which version is in use, what went back, and what can't come, also for one that is off", async () => {
  for (const id of ["one", "two"]) { files(path.join(home.root, "elsewhere", id), id, PANEL); agree(home, id, ask(home, id, path.join(home.root, "elsewhere", id), `https://example.org/${id}#1`).checksum); }
  await become({ "installed/one": "on", "installed/two": "on" });
  hub.mods.turn("installed/two", false);
  const needs = { version: "2", needs: "99.9", why: "it needs more" }, forge = { version: "99.1.0", t3: "v0.1.17", changes: "- Faster.", failed: true, isFault: true, cause: "wrong" };
  fs.writeFileSync(home.news, JSON.stringify({ lookedAt: new Date().toISOString(), forge, refused: { one: needs, two: needs, gone: needs } }));
  const own = hub.mods.list().find((one) => one.forge)!.forge!;
  assert.deepEqual([own.version, own.news], [VERSION, forge]);
  assert.deepEqual(real().map(({ blocked }) => blocked?.isOut), ["no", "no"]);
  const { blocked, project, updates } = await command("status");
  assert.deepEqual(blocked.map(({ id, version }: { id: string; version: string }) => [id, version]), [["one", "2"], ["two", "2"]]);
  assert.match(blocked[0].what, /its version 2 can't come yet: it needs t3-forge 99\.9 or newer, which isn't out yet/);
  assert.deepEqual([project.news.isFault, updates], [true, []]);
});
