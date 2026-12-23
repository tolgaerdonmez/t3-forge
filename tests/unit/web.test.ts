/** The page for a browser at an address of the user's own: nobody who isn't signed in to T3 Code gets anything of the hub. */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Home } from "../../hub/home.ts";
import { type Hub, startHub } from "../../hub/hub.ts";
import { CONNECTION_FILE } from "../../shared/brand.ts";

const ADDRESS = "https://mac.example.ts.net:3334", HOST = "mac.example.ts.net:3334", GOOD = "t3_session_3773=good", ALL = ["orchestration:read", "orchestration:operate", "terminal:operate"];
const home = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "web-")));
/** Who T3 Code knows, by their cookie. */
const known: Record<string, { sessionId: string; permissions: string[] }> = { [GOOD]: { sessionId: "phone", permissions: ALL }, "t3_session_3773=reader": { sessionId: "guest", permissions: ["orchestration:read"] } };
let isT3There = true, hub: Hub, port: number, asked: http.IncomingHttpHeaders = {};
const t3 = http.createServer((request, response) => {
  asked = request.headers;
  if (!isT3There) return void response.writeHead(503).end();
  const who = known[request.headers.cookie ?? ""];
  response.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(JSON.stringify(request.url === "/api/auth/session" ? (who ? { authenticated: true, scopes: [], ...who } : { authenticated: false }) : { path: request.url }));
});
t3.on("upgrade", (request, socket) => { socket.end(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: upgrade\r\nx-said: ${request.headers.origin} ${request.headers.cookie}\r\n\r\nhello`); });

interface Said { readonly status: number; readonly headers: http.IncomingHttpHeaders; readonly body: string }
/** Exactly this path, as no browser would write it. A stream is over when it has said something. */
const ask = (route: string, { method = "GET", ...headers }: Record<string, string> = {}, body = "") => new Promise<Said>((resolve, reject) => {
  const request = http.request({ host: "127.0.0.1", port, path: route, method, headers: { host: HOST, ...headers }, setHost: false }, (response) => {
    let said = "";
    const done = () => resolve({ status: response.statusCode!, headers: response.headers, body: said });
    response.on("data", (piece) => { said += piece; if (String(response.headers["content-type"]).includes("event-stream")) { done(); request.destroy(); } }).on("end", done);
  });
  request.on("error", reject).end(body);
});
const me = { cookie: GOOD, "sec-fetch-site": "same-origin" }, connection = async () => (JSON.parse((await ask(`/${CONNECTION_FILE}`, me)).body) as { hub: string; key: string });
const mods = async (at: string) => JSON.parse((await ask(`${at}/mods`, me)).body) as { id: string; base: string }[];

before(async () => {
  home.make();
  fs.mkdirSync(path.join(home.own, "notes"));
  fs.writeFileSync(path.join(home.own, "notes/mod.json"), JSON.stringify({ api: 1, title: "Notes", icon: "!", version: "1", places: { panel: "index.html" }, server: "server.js" }));
  fs.writeFileSync(path.join(home.own, "notes/index.html"), "<p>secret notes</p>");
  fs.writeFileSync(path.join(home.own, "notes/server.js"), "export default () => ({ read: () => 'secret notes' });");
  fs.mkdirSync(path.join(home.page, "assets"), { recursive: true });
  fs.writeFileSync(path.join(home.page, "index.html"), "<title>T3 Code</title>");
  fs.writeFileSync(path.join(home.page, "assets/main-12345678.js"), "1");
  fs.writeFileSync(path.join(home.page, CONNECTION_FILE), JSON.stringify({ hub: "http://127.0.0.1:4490", key: home.key() }));
  const { port: behind } = await new Promise<net.AddressInfo>((done) => t3.listen(0, "127.0.0.1", () => done(t3.address() as net.AddressInfo)));
  fs.writeFileSync(path.join(home.root, "config.json"), JSON.stringify({ port: 0, web: { port: 0, address: ADDRESS, t3: `http://127.0.0.1:${behind}` } }));
  hub = await startHub(home);
  assert.ok(hub.web && "port" in hub.web, JSON.stringify(hub.web));
  port = hub.web.port;
});
after(async () => { await hub.close(); t3.closeAllConnections(); t3.close(); fs.rmSync(home.root, { recursive: true, force: true }); });

test("whoever isn't signed in gets T3 Code's page, and neither the key nor any answer of the hub", async () => {
  const { hub: at } = await connection(), [{ base }] = (await mods(at)) as [{ base: string }], other = at.replace(/.$/, (last) => (last === "A" ? "B" : "A"));
  assert.match((await ask("/")).body, /T3 Code/);
  const routes = [`/${CONNECTION_FILE}`, `${at}/mods`, `${at}/events`, `${at}/windows`, `${at}/folders`, `${at}/p/x/notes/index.html`, `${other}${base}/index.html`, `${other}${base}/@frame?file=index.html`, `/.hub/x${base}/index.html`, "/mods", "/events", `${base}/index.html`, `${base}/@list.js`];
  for (const headers of [{}, { cookie: "t3_session_3773=made-up" }, { authorization: `Bearer ${home.key()}` }, { cookie: "t3_session_3773=reader" }] as Record<string, string>[])
    for (const route of routes) {
      const { status, body } = await ask(route, headers);
      // What isn't known is a route of T3 Code's page, which holds nothing.
      assert.ok(status >= 400 || body === "<title>T3 Code</title>", `${route} ${JSON.stringify(headers)}: ${status} ${body}`);
      assert.ok(!body.includes(home.key()) && !body.includes("Notes") && !body.includes("secret"), route);
    }
  for (const headers of [{}, { cookie: "t3_session_3773=reader" }]) assert.equal((await ask(`/${CONNECTION_FILE}`, headers)).status, 401);
});

test("the file with the key is never handed out, however its name is written, and signed in neither", async () => {
  const name = CONNECTION_FILE, ways = [name.toUpperCase(), `T${name.slice(1)}`, `/${name}`, `./${name}`, `assets/../${name}`, `assets/%2e%2e/${name}`, `assets%2f..%2f${name}`, `%74${name.slice(1)}`, `${name}/`, `${name}?x`, `${name}%00`, `${name}%20`, `.%2f${name}`, `..%2fpage%2f${name}`, `..%2fkey`, `../key`, "%2e%2e/key", "..\\key", ".vite/manifest.json"];
  for (const way of ways) for (const headers of [{}, me] as Record<string, string>[]) {
    const { body } = await ask(`/${way}`, headers);
    assert.ok(!body.includes(home.key()) && !body.includes("4490"), way);
  }
  assert.equal((await connection()).key, "");
});

test("signed in it works: the list, the stream, a mod's page and its own functions", async () => {
  const { hub: at } = await connection(), [{ base }] = (await mods(at)) as [{ base: string }];
  assert.match((await ask(`${at}/events`, me)).body, /open/);
  const page = await ask(`${at}${base}/index.html`, { origin: "null", "sec-fetch-site": "cross-site" });
  assert.match(page.body, /secret notes/);
  // The frame stays shut in: it has no origin, and nothing but its own address.
  const own = `${ADDRESS}${at}${base}/`, policy = String(page.headers["content-security-policy"]);
  assert.match(policy, /sandbox allow-scripts allow-forms$/);
  for (const [, places] of policy.matchAll(/(?:script|style|connect|img|font|media)-src ([^;]*)/g)) assert.deepEqual(places!.split(" ").filter((one) => one.startsWith("http")), [own]);
  assert.match(String((await ask(`${at}${base}/@frame?file=index.html`)).headers["content-security-policy"]), new RegExp(`frame-src ${own.replaceAll(/[.?]/g, "\\$&")};.*sandbox`));
  assert.equal(page.headers["access-control-allow-origin"], "null");
  assert.equal((await ask(`${at}${base}/@call/read?at=${Date.now()}`, { method: "POST", origin: "null" })).body, '{"value":"secret notes"}');
});

test("whatever a mod has under this address stays shut in, also in a tab of its own, where only the header does it", async () => {
  const folder = path.join(home.own, "notes"), extra = ["a.svg", "a.htm", "a.xhtml", "a.xml", "a.js", "a.css", "a.json", "a.txt", "a.md", "a.pdf", "noending"];
  for (const file of extra) fs.writeFileSync(path.join(folder, file), "<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>");
  const { hub: at } = await connection(), [{ base }] = (await mods(at)) as [{ base: string }], documents: string[] = [];
  for (const file of ["index.html", "@frame?file=index.html", "@list.html", "@list.js", "@page.js", "@base.css", ...extra]) {
    const { status, headers } = await ask(`${at}${base}/${file}`, me), policy = String(headers["content-security-policy"]), type = String(headers["content-type"]);
    assert.equal(status, 200, file);
    assert.match(policy, /(^|; )sandbox allow-scripts allow-forms(;|$)/, file);
    assert.doesNotMatch(policy, /allow-same-origin|allow-top-navigation|allow-popups/, file);
    assert.equal(headers["x-content-type-options"], "nosniff", file);
    if (/html|xml/.test(type)) documents.push(file);
  }
  assert.deepEqual(documents, ["index.html", "@frame?file=index.html", "@list.html", "a.svg"]);
  // What comes without one can't be a page: refusals, a function's answer, and the icons.
  const others = await Promise.all([ask(`${at}${base}/nothing.html`, me), ask(`${at}/p/x/notes/index.html`, me), ask(`/.hub/${"x".repeat(43)}${base}/index.html`, me), ask(`${at}${base}/index.html`, { ...me, method: "PUT" }), ask(`${at}${base}/@icons.css`, me), ask(`${at}${base}/@call/read?at=${Date.now()}`, { method: "POST", origin: "null" }), ask(`${at}/mods`, me)]);
  assert.deepEqual(others.map(({ status }) => status), [404, 404, 401, 405, 200, 200, 200]);
  for (const { headers } of others) { assert.match(String(headers["content-type"]), /^(text\/plain|text\/css|application\/json)/); assert.equal(headers["x-content-type-options"], "nosniff"); }
  // A mistake repeats a piece of what was sent, which must not be taken for a page of T3 Code's address.
  const wrong = await ask(`${at}${base}/@call/read?at=${Date.now()}`, { method: "POST", origin: "null" }, "<script>");
  assert.deepEqual([wrong.status, wrong.headers["content-type"]], [500, "text/plain; charset=utf-8"]);
  for (const file of extra) fs.rmSync(path.join(folder, file));
});

test("a signed-in browser doesn't ask for other pages: another name, another port, a mod", async () => {
  const { hub: at } = await connection(), others: Record<string, string>[] = [{ origin: "https://mac.example.ts.net:8443" }, { origin: "https://evil.example" }, { origin: "null" }, { "sec-fetch-site": "same-site" }, { "sec-fetch-site": "cross-site" }];
  for (const other of others) for (const route of [`/${CONNECTION_FILE}`, `${at}/mods`, `${at}/events`]) assert.equal((await ask(route, { ...me, ...other })).status, 403, `${route} ${JSON.stringify(other)}`);
  // A page may leave its origin out when it only reads. Whoever writes has to name it.
  assert.equal((await ask(`${at}/install`, { cookie: GOOD, method: "POST" }, "{}")).status, 403);
  for (const host of ["evil.example", "127.0.0.1", "mac.example.ts.net", "mac.example.ts.net:3333"]) for (const route of ["/", `/${CONNECTION_FILE}`, "/api/auth/session", `${at}/mods`]) assert.equal((await ask(route, { ...me, host })).status, 403, `${host}${route}`);
  assert.equal((await ask(`${at}/mods`, me)).headers["access-control-allow-origin"], undefined);
});

test("a session that ends takes everything along, also what a mod's open page asks", async (context) => {
  const { hub: at } = await connection(), [{ base }] = (await mods(at)) as [{ base: string }], now = Date.now();
  const { [GOOD]: mine } = known;
  delete known[GOOD];
  try {
    assert.equal((await ask(`${at}/mods`, me)).status, 401);
    context.mock.method(Date, "now", () => now + 6000);
    assert.equal((await ask(`${at}${base}/index.html`)).status, 401);
    known[GOOD] = { ...mine!, sessionId: "another" };
    assert.equal((await ask(`${at}/mods`, me)).status, 401);
    assert.notEqual((await connection()).hub, at);
    // T3 Code is away for a moment: nobody is signed in, and nobody is told that they aren't.
    isT3There = false;
    assert.equal((await ask(`/${CONNECTION_FILE}`, me)).status, 503);
  } finally { isT3There = true; known[GOOD] = mine!; }
});

test("T3 Code's own requests and its socket go through as they came", async () => {
  assert.equal((await ask("/api/x?y=1", { origin: ADDRESS, cookie: "a=b", "x-forwarded-proto": "https" })).body, '{"path":"/api/x?y=1"}');
  assert.deepEqual([asked.host, asked.origin, asked.cookie, asked["x-forwarded-proto"]], [HOST, ADDRESS, "a=b", "https"]);
  const socket = (host: string, route: string) => new Promise<string>((resolve) => {
    const wire = net.connect(port, "127.0.0.1", () => wire.write(`GET ${route} HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${ADDRESS}\r\nCookie: ${GOOD}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`));
    let said = "";
    wire.on("data", (piece) => (said += piece)).on("close", () => resolve(said)).on("end", () => wire.end());
  });
  assert.match(await socket(HOST, "/ws?a"), new RegExp(`101[^]*${ADDRESS} ${GOOD}[^]*hello$`));
  // Any page a browser shows can ask for a socket here. An address that is none must not end the hub.
  for (const [host, route] of [["evil.example", "/ws"], [HOST, "/.hub/x/events"], [HOST, "//"], [HOST, "http://["]] as const) assert.match(await socket(host, route), /^HTTP\/1.1 403/);
});

test("it listens on this computer only, follows a new page by itself, and says no to an address in the clear", async () => {
  const outside = Object.values(os.networkInterfaces()).flat().find((one) => one?.family === "IPv4" && !one.internal)?.address;
  if (outside) await assert.rejects(new Promise((done, no) => net.connect(port, outside, () => done(1)).on("error", no)));
  const head = (await ask("/")).headers;
  assert.match(String(head["content-security-policy"]), /frame-ancestors 'none'/);
  assert.equal((await ask("/", { "if-none-match": String(head.etag) })).status, 304);
  assert.match(String((await ask("/assets/main-12345678.js")).headers["cache-control"]), /immutable/);
  const fresh = `${home.page}.new`;
  fs.mkdirSync(path.join(fresh, "assets"), { recursive: true });
  fs.writeFileSync(path.join(fresh, "index.html"), "<title>Newer</title>");
  fs.writeFileSync(path.join(fresh, "assets/main-87654321.js"), "2");
  fs.renameSync(home.page, `${home.page}.old`); fs.renameSync(fresh, home.page);
  assert.match((await ask("/some/thread", { "accept-encoding": "identity" })).body, /Newer/);
  assert.deepEqual([(await ask("/assets/main-87654321.js")).body, (await ask("/assets/main-12345678.js")).status], ["2", 404]);
  const bad = new Home(fs.mkdtempSync(path.join(os.tmpdir(), "web-")));
  for (const web of [{ port: 1, address: "http://mac.example.ts.net" }, { port: 1, address: "nothing" }, { address: ADDRESS }]) { fs.writeFileSync(path.join(bad.root, "config.json"), JSON.stringify({ web })); assert.throws(() => bad.config(), /"web" needs/); }
  fs.rmSync(bad.root, { recursive: true, force: true });
});
