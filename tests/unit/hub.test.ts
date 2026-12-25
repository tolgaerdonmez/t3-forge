/** Who gets what from the hub. Asked over real connections, as a page or a stranger would. */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { ask as askFor } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Hub, startHub } from "../../hub/hub.ts";
import { checksum, readLock, writeLock } from "../../hub/lock.ts";
import type { ModInfo } from "../../shared/protocol.ts";

let home: Home, hub: Hub, key: string;
const PAGE = "t3code://app";
const manifest = (more: object = {}) => JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, ...more });
const put = (folder: string, files: Record<string, string>) => { for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); } };
interface Answer { status: number; headers: http.IncomingHttpHeaders; text: string }
const ask = (route: string, headers: Record<string, string> = {}, method = "GET", body?: string) => new Promise<Answer>((resolve, reject) => {
  const request = http.request({ host: "127.0.0.1", port: hub.port, path: route, method, headers }, (response) => { let text = ""; response.on("data", (chunk) => (text += chunk)); response.on("end", () => resolve({ status: response.statusCode!, headers: response.headers, text })); });
  request.on("error", reject);
  request.end(body);
});
const mine = () => ({ origin: PAGE, authorization: `Bearer ${key}` });
/** A call as a page makes it: what comes back, or why nothing did. */
const callOf = async (base: string, name: string, body = "", query = "") => { const { status, text } = await ask(`${base}/@call/${name}${query}`, {}, "POST", body); return status === 200 ? (JSON.parse(text) as { value?: unknown; error?: string }) : { status }; };
const mod = async (id: string) => (JSON.parse((await ask("/mods", mine())).text) as ModInfo[]).find((one) => one.id === id)!;
const until = async (test: () => Promise<boolean>) => { for (let tries = 0; tries < 100; tries++) { if (await test()) return; await new Promise((resolve) => setTimeout(resolve, 30)); } assert.fail("it never happened"); };

before(async () => {
  home = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "hub-")));
  key = home.key();
  put(path.join(home.own, "one"), { "mod.json": manifest({ server: "server.js", uses: ["network:api.example.org"] }), "index.html": "<p>one", ".hidden": "hidden", "server.js": "export default ({ send }) => { send('word', 'hello'); return { echo: (input) => input, names: () => Object.keys(process.env) }; };" });
  put(path.join(home.own, "two"), { "mod.json": manifest({ title: "Two" }), "index.html": "<p>two" });
  put(home.root, { "outside.txt": "outside" });
  fs.symlinkSync(path.join(home.root, "outside.txt"), path.join(home.own, "one", "link.txt"));
  put(path.join(home.installed, "good"), { "mod.json": manifest({ title: "Good" }), "index.html": "<p>good" });
  put(path.join(home.installed, "unknown"), { "mod.json": manifest(), "index.html": "<p>unknown" });
  writeLock(home.lockFile, { good: { source: "a test", version: "1", rights: [], checksum: checksum(path.join(home.installed, "good")) } });
  hub = await startHub(home, { port: 0 });
});
after(async () => { await hub.close(); fs.rmSync(home.root, { recursive: true, force: true }); });

test("only T3 Code's page with the key gets the list", async () => {
  assert.equal((await ask("/mods", mine())).status, 200);
  assert.equal((await ask("/mods", { origin: PAGE })).status, 401);
  assert.equal((await ask("/mods", { origin: PAGE, authorization: `Bearer ${key.slice(0, -1)}x` })).status, 401);
  assert.equal((await ask("/events", { origin: PAGE })).status, 401);
  for (const origin of ["https://evil.example", "null", "http://localhost:3000"]) {
    const answer = await ask("/mods", { ...mine(), origin });
    assert.equal(answer.status, 403, origin);
    assert.equal(answer.headers["access-control-allow-origin"], undefined);
  }
});
test("the desktop app may read the answers although it sends no origin", async () => {
  const { base } = await mod("one"), shown = { authorization: `Bearer ${key}` };
  for (const [route, headers, method] of [["/mods", shown, "GET"], ["/mods", {}, "OPTIONS"], [`${base}/index.html`, {}, "GET"]] as const)
    assert.equal((await ask(route, headers, method)).headers["access-control-allow-origin"], PAGE, `${method} ${route}`);
  assert.equal((await ask("/mods")).status, 401);
  assert.equal((await ask(`${base}/index.html`, { origin: "null" })).headers["access-control-allow-origin"], "null");
});
test("a web page's own domain that points at this computer is turned away", async () => {
  assert.equal((await ask("/mods", { ...mine(), host: `evil.example:${hub.port}` })).status, 403);
});
test("one mod's address opens nothing of another", async () => {
  const one = await mod("one"), two = await mod("two");
  assert.match((await ask(`${one.base}/index.html`)).text, /one/);
  assert.equal((await ask(`${one.base.replace("/one", "/two")}/index.html`)).status, 404);
  assert.deepEqual(await callOf(two.base, "echo", "1"), { status: 409 });
  assert.equal((await ask("/p/x/one/index.html")).status, 404);
});
test("a mod's address can't leave its folder", async () => {
  const { base } = await mod("one");
  for (const bad of ["../two/index.html", "..%2f..%2fkey", "%2e%2e/%2e%2e/key", "link.txt", ".hidden", "%00", "index.html/.."]) assert.notEqual((await ask(`${base}/${bad}`)).status, 200, bad);
});
test("a page may load only its own files and the hosts it named", async () => {
  const { base } = await mod("one"), policy = String((await ask(`${base}/index.html`)).headers["content-security-policy"]);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /'wasm-unsafe-eval'/);
  assert.match(policy, /sandbox allow-scripts allow-forms/);
  assert.ok(policy.includes(`connect-src http://127.0.0.1:${hub.port}${base}/ https://api.example.org wss://api.example.org;`), policy);
});
test("the server part answers calls, and sees no variables of the shell", async () => {
  const { base } = await mod("one");
  assert.deepEqual(await callOf(base, "echo", '{"a":1}'), { value: { a: 1 } });
  assert.match((await callOf(base, "constructor")).error!, /has no "constructor"/);
  const names = (await callOf(base, "names")).value as string[];
  assert.ok(names.every((name) => ["PATH", "HOME", "USER", "LANG", "TMPDIR", "TZ"].includes(name) || /^(NODE_CHANNEL|__CF)/.test(name)), names.join(" "));
});
test("a call that waited longer than its page did is never run", async () => {
  const { base } = await mod("one"), sent = (msAgo: number) => callOf(base, "echo", "1", `?at=${Date.now() - msAgo}`);
  assert.deepEqual(await sent(5500), { status: 410 });
  assert.deepEqual(await sent(1000), { value: 1 });
});
test("the page's one connection brings every mod's topics, now and later, and what they told before an edit no more", async () => {
  put(path.join(home.own, "tells"), { "index.html": "<p>tells", "server.js": "export default ({ send }) => { send('old', 1); return { say: (value) => void send('new', value) }; };", "mod.json": manifest({ server: "server.js" }) });
  await until(async () => (await callOf((await mod("tells"))?.base ?? "", "say", '"a\\nb"')).value === null);
  let told = "";
  const events = http.get({ host: "127.0.0.1", port: hub.port, path: "/events", headers: mine() }, (response) => response.on("data", (chunk) => (told += chunk)));
  const has = (text: string) => until(async () => told.includes(text));
  await has('event: topic\ndata: ["one","word"]\ndata: "hello"\n\n');
  await has('data: ["tells","new"]\ndata: "a\\nb"\n\n');
  await callOf((await mod("tells")).base, "say");
  await has('data: ["tells","new"]\ndata: \n\n');
  told = "";
  put(path.join(home.own, "tells"), { "server.js": "export default ({ send }) => { send('other', 1); };" });
  await has('data: ["tells","other"]\ndata: 1\n\n');
  assert.ok(told.indexOf('event: forget\ndata: {"id":"tells"}') < told.indexOf('["tells","other"]') && told.includes("event: forget"), told);
  events.destroy();
  assert.equal((await ask(`${(await mod("one")).base}/@events`)).status, 404, "a mod's page has no connection of its own");
});
test("an installed mod runs only as the user agreed to it", async () => {
  assert.equal((await mod("good")).error, undefined);
  assert.match((await mod("unknown")).error!, /Nobody agreed/);
  assert.equal((await ask(`${(await mod("unknown")).base}/index.html`)).status, 404);
  fs.appendFileSync(path.join(home.installed, "good/index.html"), "<script>changed</script>");
  await until(async () => /changed after it was installed/.test((await mod("good")).error ?? ""));
  assert.equal((await ask(`${(await mod("good")).base}/index.html`)).status, 404);
});
test("a mod that waits is shown to the page, runs nothing, and only the page can say yes to it", async () => {
  const from = path.join(home.root, "elsewhere/asked"), post = (route: string, headers: Record<string, string>, body: unknown) => ask(route, headers, "POST", JSON.stringify(body));
  put(from, { "mod.json": manifest({ title: "Asked", server: "server.js" }), "index.html": "<p>asked", "server.js": "export default () => ({ here: () => 1 });" });
  const { checksum } = askFor(home, "asked", from, "a test");
  await until(async () => (await mod("@asks/asked"))?.asks?.rights[0] === "runs a program on this computer with all your rights");
  assert.equal(await mod("asked"), undefined);
  const yes = { id: "asked", checksum };
  assert.equal((await post("/install", { origin: PAGE }, yes)).status, 401);
  assert.equal((await post("/install", { ...mine(), origin: "null" }, yes)).status, 403);
  assert.equal((await post("/install", mine(), { ...yes, checksum: "0".repeat(64) })).status, 409);
  assert.equal((await post("/decline", mine(), { id: "../own" })).status, 204);
  assert.ok(fs.existsSync(path.join(home.own, "one")), "only what waits can be thrown away");
  assert.equal((await post("/install", mine(), yes)).status, 204);
  await until(async () => (await mod("asked"))?.title === "Asked");
  assert.equal(await mod("@asks/asked"), undefined);
  assert.equal((await ask("/windows", mine())).text, "0");
});
test("an own mod with the name of an installed one takes its place only when the reader says so", async () => {
  put(path.join(home.own, "good"), { "mod.json": manifest({ title: "Mine" }), "index.html": "<p>mine" });
  await until(async () => hub.mods.list().some(({ key, off }) => key === "own/good" && off?.asks === true));
  assert.notEqual((await mod("good")).title, "Mine");
  hub.mods.turn("own/good", true, true);
  assert.equal((await mod("good")).title, "Mine");
});
test("the key and the folder are the user's alone", { skip: process.platform === "win32" }, () => {
  assert.equal(fs.statSync(path.join(home.root, "key")).mode & 0o077, 0);
  assert.equal(fs.statSync(home.root).mode & 0o077, 0);
});
test("a server part that writes into its own folder isn't started again, only for its own code", async () => {
  const folder = path.join(home.own, "busy"), starts = () => fs.readFileSync(path.join(home.data, "busy/starts"), "utf8").length;
  const heard: string[] = [], events = http.get({ host: "127.0.0.1", port: hub.port, path: "/events", headers: mine() }, (response) => response.on("data", (chunk) => heard.push(...String(chunk).split("\n\n").filter((one) => one.includes("changed") && one.includes('"busy"')))));
  put(folder, {
    "helper.js": "export const word = 'one';", "index.html": "<p>busy",
    "server.js": `import fs from "node:fs"; import path from "node:path"; import { word } from "./helper.js";
      export default ({ dataDir }) => {
        fs.appendFileSync(path.join(dataDir, "starts"), "x"); let n = 0;
        setInterval(() => { for (const file of ["state.txt", "state.json", "made.js"]) fs.writeFileSync(path.join(import.meta.dirname, file), String(n++)); }, 100);
        return { word: () => word };
      };`,
  });
  put(folder, { "mod.json": manifest({ title: "Busy", server: "server.js" }) });
  const word = async () => (await callOf((await mod("busy"))?.base ?? "", "word")).value;
  await until(async () => (await word()) === "one");
  assert.match((await ask(`${(await mod("busy")).base}/index.html`)).text, /busy/);
  await new Promise((resolve) => setTimeout(resolve, 700)); // past the hub's second look at the files
  const [before, told] = [starts(), heard.length];
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(starts(), before);
  assert.equal(heard.length, told, "pages aren't told to load again");

  put(folder, { "helper.js": "export const word = 'two';" });
  await until(async () => (await word()) === "two");
  assert.equal(starts(), before + 1);
  const page = heard.length;
  put(folder, { "index.html": "<p>new" });
  await until(async () => heard.length > page);
  assert.equal(starts(), before + 1);
  events.destroy();
});
test("one save that the watcher reports twice tells the page once", async () => {
  const folder = path.join(home.own, "once"), file = path.join(folder, "index.html"), heard: string[] = [];
  let events: http.ClientRequest | undefined;
  const opened = new Promise<void>((resolve) => { events = http.get({ host: "127.0.0.1", port: hub.port, path: "/events", headers: mine() }, (response) => response.on("data", (chunk) => { heard.push(...String(chunk).split("\n\n").filter((one) => one.includes("event: changed") && one.includes('"id":"once"'))); resolve(); })); });
  await opened;
  put(folder, { "mod.json": manifest({ title: "Once" }), "index.html": "<p>one</p>" });
  await until(async () => (await mod("once"))?.title === "Once");
  assert.match((await ask(`${(await mod("once")).base}/index.html`)).text, /one/);
  await until(async () => heard.length >= 1);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const before = heard.length, date = new Date(1_700_000_010_000);
  // A real change is told once.
  fs.writeFileSync(file, "<p>two</p>"); fs.utimesSync(file, date, date);
  await until(async () => heard.length > before);
  const told = heard.length;
  // The same save reported again, with the same size and time: nothing changed, so nobody is told again.
  fs.writeFileSync(file, "<p>two</p>"); fs.utimesSync(file, date, date);
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(heard.length, told, "one save is not told twice");
  // A later change still reaches the page.
  const later = new Date(1_700_000_020_000);
  fs.writeFileSync(file, "<p>three</p>"); fs.utimesSync(file, later, later);
  await until(async () => heard.length > told);
  assert.match((await ask(`${(await mod("once")).base}/index.html`)).text, /three/);
  events?.destroy();
});
test("one that writes and then stops gets its three tries, no more, until somebody changes something", async () => {
  const folder = path.join(home.own, "crash"), starts = () => fs.readFileSync(path.join(home.data, "crash/starts"), "utf8").length;
  put(folder, { "index.html": "<p>crash", "server.js": `import fs from "node:fs"; import path from "node:path";
    export default ({ dataDir }) => { fs.appendFileSync(path.join(dataDir, "starts"), "x"); fs.writeFileSync(path.join(import.meta.dirname, "state.json"), String(Date.now())); setTimeout(() => { throw new Error("on purpose"); }, 30); };` });
  put(folder, { "mod.json": manifest({ title: "Crash", server: "server.js" }) });
  await until(async () => /on purpose/.test((await mod("crash"))?.error ?? ""));
  const before = starts();
  await new Promise((resolve) => setTimeout(resolve, 2500));
  assert.ok(starts() - before <= 2, `${starts() - before} more starts in 2.5 s`);
  put(folder, { "server.js": "export default () => ({ fine: () => 1 });" });
  await until(async () => (await callOf((await mod("crash")).base, "fine")).value === 1);
  assert.equal((await mod("crash")).error, undefined);
});
test("one that gave up over damaged data starts again when somebody repairs it, and its own last words don't count", async () => {
  const folder = path.join(home.own, "damaged"), data = path.join(home.data, "damaged"), starts = () => fs.readFileSync(path.join(home.root, "starts"), "utf8").length;
  put(data, { "state.json": '{"half' });
  put(folder, { "index.html": "<p>damaged", "server.js": `import fs from "node:fs"; import path from "node:path";
    export default ({ dataDir }) => { fs.appendFileSync(${JSON.stringify(path.join(home.root, "starts"))}, "x"); fs.appendFileSync(path.join(dataDir, "last-words"), "x"); const state = JSON.parse(fs.readFileSync(path.join(dataDir, "state.json"), "utf8")); return { state: () => state }; };` });
  put(folder, { "mod.json": manifest({ title: "Damaged", server: "server.js" }) });
  await until(async () => /JSON/.test((await mod("damaged"))?.error ?? ""));
  // It gives up after its third try more, seven seconds in.
  for (const end = Date.now() + 12_000; starts() < 4 && Date.now() < end; ) await new Promise((resolve) => setTimeout(resolve, 200));
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(starts(), 4);
  put(data, { "state.json": '{"whole":true}' });
  await until(async () => JSON.stringify((await callOf((await mod("damaged")).base, "state")).value) === '{"whole":true}');
  assert.equal((await mod("damaged")).error, undefined);
  assert.equal(starts(), 5);
});
test("a page's mistake about one topic is forgotten with the next word on it, any other stays", async () => {
  put(path.join(home.own, "topical"), { "index.html": "<p>topical", "server.js": "export default ({ send }) => ({ say: () => void send('questions', 1) });", "mod.json": manifest({ title: "Topical", server: "server.js" }) });
  await until(async () => (await callOf((await mod("topical"))?.base ?? "", "say")).value === null);
  const { base } = await mod("topical"), says = (message: string, topic?: string) => ask(`${base}/@error`, {}, "POST", JSON.stringify({ message, since: Date.now(), topic })), error = async () => (await mod("topical")).error;
  await says("no options", "questions");
  assert.equal(await error(), "no options");
  await callOf(base, "say");
  assert.equal(await error(), undefined);
  for (const topic of [undefined, "other"]) {
    await says(`a mistake about ${topic}`, topic);
    await callOf(base, "say");
    assert.equal(await error(), `a mistake about ${topic}`);
  }
});
test("a mod with a dot before its folder's name is off, and on again without a new question", async () => {
  const at = (name: string) => path.join(home.installed, name);
  put(at("calm"), { "mod.json": manifest({ title: "Calm" }), "index.html": "<p>calm" });
  writeLock(home.lockFile, { ...readLock(home.lockFile), calm: { source: "a test", version: "1", rights: [], checksum: checksum(at("calm")) } });
  await until(async () => (await mod("calm"))?.title === "Calm" && (await mod("calm")).error === undefined);
  fs.renameSync(at("calm"), at(".calm"));
  await until(async () => (await mod("calm")) === undefined);
  fs.renameSync(at(".calm"), at("calm"));
  await until(async () => (await mod("calm"))?.title === "Calm" && (await mod("calm")).error === undefined);
});
test("server parts hear T3 Code's threads if they may, also one that starts later", async () => {
  const hears = "export default ({ threads }) => { let all = null; threads((list) => { all = list; }); return { all: () => all }; };";
  put(path.join(home.own, "hears"), { "index.html": "<p>hears", "server.js": hears, "mod.json": manifest({ title: "Hears", server: "server.js", uses: ["threads"] }) });
  put(path.join(home.own, "deaf"), { "index.html": "<p>deaf", "server.js": hears, "mod.json": manifest({ title: "Deaf", server: "server.js" }) });
  await until(async () => (await mod("deaf"))?.title === "Deaf" && (await mod("hears"))?.title === "Hears");
  const all = async (id: string) => JSON.stringify((await callOf((await mod(id)).base, "all")).value);
  assert.equal((await mod("hears")).follows, true);
  assert.equal((await mod("deaf")).follows, undefined);
  assert.equal(await all("hears"), "null");
  const threads = JSON.stringify([{ id: "e:1", title: "Grün 🌱" }]);
  assert.equal((await ask("/threads", { origin: PAGE }, "POST", threads)).status, 401);
  assert.equal((await ask("/threads", { ...mine(), origin: "https://evil.example" }, "POST", threads)).status, 403);
  assert.equal((await ask("/threads", mine(), "POST", "{}")).status, 400);
  assert.equal((await ask("/threads", mine(), "POST", threads)).status, 204);
  await until(async () => (await all("hears")) === threads);
  assert.equal(await all("deaf"), "null");
  // Started again: it hears them at once.
  put(path.join(home.own, "hears"), { "server.js": hears.replace("all: ()", "again: () => 1, all: ()") });
  await until(async () => (await callOf((await mod("hears")).base, "again")).value === 1);
  await until(async () => (await all("hears")) === threads);
});

test("a mod that comes in the moment the hub starts is found, also when it is the first one", async () => {
  // Without the look after the start about half of these are missed on macOS.
  await Promise.all(Array.from({ length: 8 }, async () => {
    const empty = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "empty-")));
    fs.mkdirSync(empty.own, { recursive: true });
    const other = await startHub(empty, { port: 0 });
    try {
      put(path.join(empty.own, "first"), { "mod.json": manifest(), "index.html": "<p>first" });
      await until(async () => other.mods.list().some((one) => one.id === "first" && one.error === undefined));
    } finally { await other.close(); fs.rmSync(empty.root, { recursive: true, force: true }); }
  }));
});
