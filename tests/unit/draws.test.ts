/** Two plugins can't draw one list. Whoever draws keeps it, and only a choice gives it to another one. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, beforeEach, test } from "node:test";
import { agree } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Hub, startHub } from "../../hub/hub.ts";
import { envName } from "../../shared/brand.ts";

const ROOT = path.join(import.meta.dirname, "../.."), made: string[] = [];
let home: Home, hub: Hub;
const manifest = (title: string, places: object) => JSON.stringify({ api: 1, title, icon: "list", version: "1", places });
/** As a folder that is there at once, like an agent's or an installed one. */
const bring = (id: string, places: object = { list: "list.js" }, text = manifest(id.toUpperCase(), places)) => {
  const folder = path.join(home.own, id);
  fs.mkdirSync(`${home.root}/.new/${id}`, { recursive: true });
  for (const [file, content] of Object.entries({ "plugin.json": text, "list.js": "", "beside.js": "", "index.html": "<p>one" })) fs.writeFileSync(`${home.root}/.new/${id}/${file}`, content);
  fs.renameSync(`${home.root}/.new/${id}`, folder);
};
const leave = (id: string) => fs.rmSync(path.join(home.own, id), { recursive: true });
const until = async (what: string, test: () => boolean) => { for (let tries = 0; tries < 150; tries++) { if (test()) return; await new Promise((resolve) => setTimeout(resolve, 20)); } assert.fail(`it never happened: ${what}`); };
const known = (id: string) => hub.plugins.folders().has(id), by = (place: "list" | "beside" = "list") => hub.plugins.drawers()[place].by;
/** What the page is told says the same as the hub knows. */
const told = () => hub.plugins.list().filter(({ draws }) => draws?.includes("list")).map(({ id }) => id);
const start = async () => { hub = await startHub(home, { port: 0 }); fs.writeFileSync(path.join(home.root, "config.json"), JSON.stringify({ port: hub.port })); };
/** Beside this process: it has to go on answering as the hub. */
const command = (...words: string[]) => new Promise<Record<string, any>>((resolve) => {
  const child = spawn(process.execPath, [path.join(ROOT, "cli/main.ts"), ...words, "--json"], { env: { ...process.env, [envName("HOME")]: home.root }, stdio: ["ignore", "pipe", "ignore"] });
  let out = "";
  child.stdout.on("data", (text) => (out += text));
  child.on("close", (status) => resolve({ ...JSON.parse(out), status }));
});

beforeEach(async () => { home = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "draws-"))).make(); made.push(home.root); await start(); });
afterEach(() => hub.close());
after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });

test("whoever was there first keeps the list, whatever the others are called, also after a restart", async () => {
  bring("middle");
  await until("it draws", () => by() === "middle");
  for (const later of ["a-first", "z-last"]) { bring(later); await until(`${later} is there`, () => known(later)); }
  assert.deepEqual([by(), told()], ["middle", ["middle"]]);
  assert.deepEqual(hub.plugins.drawers().list.could, ["a-first", "middle", "z-last"]);
  await hub.close(); await start();
  assert.deepEqual([by(), told()], ["middle", ["middle"]]);
});

test("of two that are there at once it is the first by name, and it stays that one", async () => {
  await hub.close();
  bring("two"); bring("one");
  await start();
  assert.equal(by(), "one");
  bring("another");
  await until("a third is there", () => known("another"));
  assert.equal(by(), "one");
});

test("when the chosen one goes or breaks T3 Code draws, no other one by surprise, and it has the list again when it is back", async () => {
  bring("mine");
  await until("it draws", () => by() === "mine");
  bring("other");
  await until("the other is there", () => known("other"));
  fs.writeFileSync(path.join(home.own, "mine/plugin.json"), "{ half");
  await until("it is broken", () => by() === null);
  assert.deepEqual(told(), []);
  fs.writeFileSync(path.join(home.own, "mine/plugin.json"), manifest("MINE", { list: "list.js" }));
  await until("the repair", () => by() === "mine");
  leave("mine");
  await until("it is gone", () => !known("mine"));
  assert.deepEqual(hub.plugins.drawers().list, { by: null, chosen: "mine", could: ["other"] });
  await hub.close(); await start();
  assert.equal(by(), null);
  bring("mine");
  await until("it is back", () => by() === "mine");
});

test("with nobody left the next one that comes has the place", async () => {
  bring("old");
  await until("it draws", () => by() === "old");
  leave("old");
  await until("it is gone", () => !known("old"));
  bring("new");
  await until("the new one draws", () => by() === "new");
});

test("a broken one that is alone keeps its place from one that comes meanwhile", async () => {
  bring("mine");
  await until("it draws", () => by() === "mine");
  fs.writeFileSync(path.join(home.own, "mine/plugin.json"), "{ half");
  await until("it is broken", () => by() === null);
  bring("other");
  await until("the other is there", () => known("other"));
  assert.equal(by(), null);
  fs.writeFileSync(path.join(home.own, "mine/plugin.json"), manifest("MINE", { list: "list.js" }));
  await until("the repair", () => by() === "mine");
});

test("T3 Code can be chosen, and stays chosen when one comes and after a restart; the place beside answers is chosen apart", async () => {
  bring("both", { list: "list.js", beside: "beside.js" });
  await until("it draws", () => by() === "both" && by("beside") === "both");
  assert.deepEqual((await command("draws", "list", "--t3-code")).list, { by: null, chosen: null, could: ["both"] });
  bring("other");
  await until("the other is there", () => known("other"));
  await hub.close(); await start();
  assert.deepEqual([by(), by("beside")], [null, "both"]);
});

test("the command chooses, and says what an agent has to know; status and install name who stands back, and why", async () => {
  bring("mine");
  await until("it draws", () => by() === "mine");
  bring("other");
  await until("the other is there", () => known("other"));
  const back = (state: Record<string, any>) => Object.fromEntries(state.plugins.map((one: { id: string; standsBack: unknown[] }) => [one.id, one.standsBack]));
  assert.deepEqual(back(await command("list")), { mine: [], other: [{ place: "list", why: "“MINE” draws the thread list now, and keeps it.", command: "node cli/main.ts draws list other" }] });

  const from = path.join(home.root, ".new/third");
  fs.mkdirSync(from, { recursive: true });
  for (const [file, text] of [["plugin.json", manifest("Third", { list: "list.js" })], ["list.js", ""]] as const) fs.writeFileSync(path.join(from, file), text);
  const asked = await command("install", from);
  assert.deepEqual([asked.wants, asked.standsBack[0].command], [["list"], "node cli/main.ts draws list third"]);
  agree(home, "third", asked.checksum);
  await until("the third is there", () => known("third"));
  assert.equal(by(), "mine");

  const [chosen, wrong, unknown, half] = await Promise.all([command("draws", "list", "other"), command("draws", "beside", "other"), command("draws", "panel"), command("draws", "--t3-code")]);
  assert.deepEqual([chosen.ok, chosen.list.by, by()], [true, "other", "other"]);
  for (const one of [wrong, unknown, half]) assert.deepEqual([one.ok, one.status], [false, 1]);
  assert.match(wrong.problem, /"other" has nothing for beside answers/);
  leave("other");
  await until("the chosen one is gone", () => !known("other"));
  assert.match(JSON.stringify(back(await command("list")).mine), /T3 Code draws the thread list itself now, and that stays\. \\"other\\" was chosen, and is gone\./);
});

test("only the page's key changes it, and only to somebody who has something for the place", async () => {
  bring("mine");
  await until("it draws", () => by() === "mine");
  const post = (body: unknown, key = home.key()) => fetch(`http://127.0.0.1:${hub.port}/draws`, { method: "POST", headers: { authorization: `Bearer ${key}`, origin: "t3code://app" }, body: JSON.stringify(body) }).then(({ status }) => status);
  assert.deepEqual(await Promise.all([post({ place: "list", by: null }, "wrong"), post({ place: "list", by: "nobody" }), post({ place: "panel", by: "mine" }), post({ place: "list" }), post({ place: "beside", by: "mine" })]), [401, 409, 400, 400, 409]);
  assert.equal(by(), "mine");
  fs.writeFileSync(home.draws, "{ half");
  await hub.close(); await start();
  assert.equal(by(), "mine");
});
