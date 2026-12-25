/**
 * The hub: a small server on this computer that hands mods to T3 Code's page.
 * Two kinds of callers: the page, which shows the key, and a mod's own frame, which only knows the secret path of that one mod.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { networkHosts, SHARED } from "../shared/manifest.ts";
import { iconStyles } from "../shared/icons.ts";
import { agree, decline } from "./asks.ts";
import { DESKTOP, type Home } from "./home.ts";
import { type HubEvent, Mods } from "./mods.ts";
import { signature } from "./full.ts";
import { startWeb, type Way } from "./web.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
};
const API = path.join(import.meta.dirname, "../api");
const API_FILES: Record<string, readonly string[]> = { "@page.js": ["link.js", "page.js"], "@base.css": ["base.css"], "@list.html": ["list.html"], "@list.js": ["link.js", "list.js"] };
const ICONS = iconStyles(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../shared/icons.json"), "utf8")) as Record<string, string>);
const FRAME = fs.readFileSync(path.join(API, "frame.html"), "utf8");
/** The one script in there, and no other. */
const FRAME_SCRIPT = `'sha256-${createHash("sha256").update(/<script>([^]*?)<\/script>/.exec(FRAME)![1]!).digest("base64")}'`;
const BODY_LIMIT = 5_000_000;
/** A page gives up a call a second later, see api/link.js. */
const TAKE_MS = 5000;
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** As text only when it is whole: a letter can lie across two pieces. */
async function bodyOf(request: http.IncomingMessage): Promise<string> {
  const pieces: Buffer[] = [];
  let size = 0;
  for await (const piece of request) { size += piece.length; if (size > BODY_LIMIT) throw new TooLong(); pieces.push(piece); }
  return Buffer.concat(pieces).toString("utf8");
}
class TooLong extends Error { constructor() { super("Too long"); } }

const answers = (response: http.ServerResponse) => ({
  end: (status: number, text = "") => void response.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text),
  json: (value: unknown) => void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value ?? null)),
});

export interface Hub { /** Where T3 Code's page with mods is for browsers, or why it isn't. */ readonly web: { readonly port: number } | { readonly error: string } | null; readonly port: number; readonly mods: Mods; readonly close: () => Promise<void> }

export async function startHub(home: Home, options: { port?: number; /** apps/web of T3 Code's sources, for the tool in there. */ t3?: () => string } = {}): Promise<Hub> {
  home.make();
  const { origins, port: wanted, web } = home.config(), key = home.key();
  /** One for every window with our page. That page hands each mod what is its own. */
  const windows = new Set<http.ServerResponse>();
  const written = (event: HubEvent) => `event: ${event.kind}\ndata: ${event.kind === "topic" ? `${JSON.stringify([event.id, event.topic])}\ndata: ${JSON.stringify(event.value) ?? ""}` : JSON.stringify({ id: event.id })}\n\n`;
  const tell = (event: HubEvent) => { if (windows.size > 0) { const text = written(event); for (const window of windows) window.write(text); } };
  const mods = new Mods(home, tell, options.t3);

  const open = (response: http.ServerResponse) => {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(": open\n\n");
    for (const topic of mods.topics()) response.write(written({ kind: "topic", ...topic }));
    windows.add(response);
    response.on("close", () => windows.delete(response));
  };

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error) => { if (!response.headersSent) response.writeHead(error instanceof TooLong ? 413 : 500, { "content-type": "text/plain; charset=utf-8" }); response.end(String(error instanceof Error ? error.message : error)); });
  });
  const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    const { end } = answers(response);
    response.setHeader("cache-control", "no-store");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-content-type-options", "nosniff");
    // Another name for this address would mean that a web page's own domain points here.
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(request.headers.host ?? "")) return end(403, "Wrong host");
    // The desktop app takes the origin off what its window sends, but its browser still wants to read it in the answer.
    // Only the key lets a caller in, and web pages can't leave their origin out.
    const url = new URL(request.url ?? "/", `http://${request.headers.host}`), origin = request.headers.origin ?? DESKTOP;

    if (url.pathname.startsWith("/p/")) return forMod(request, response, url, { base: url.origin, pages: origins });
    if (!origins.includes(origin)) return end(403, "This page may not use the hub");
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("vary", "origin");
    response.setHeader("access-control-allow-headers", "authorization");
    if (request.method === "OPTIONS") return end(204);
    const shown = request.headers.authorization?.replace(/^Bearer /, "") ?? url.searchParams.get("key") ?? "";
    if (!same(shown, key)) return end(401, "Wrong key");
    return forPage(request, response, url);
  };

  /** For T3 Code's page. Whoever calls this has made sure that it is the one who asks. */
  const forPage = async (request: http.IncomingMessage, response: http.ServerResponse, url: URL) => {
    const { end, json } = answers(response);
    if (url.pathname === "/mods") return json(mods.list());
    // Everything that runs in T3 Code's own page comes through here.
    if (url.pathname === "/full") {
      const id = url.searchParams.get("id") ?? "";
      try { const script = await mods.full(id); return script ? json({ ...script, proof: signature(home.proof(), id, script.code) }) : end(404, "No such mod"); }
      catch (error) { return end(409, error instanceof Error ? error.message : String(error)); }
    }
    if (url.pathname === "/folders") return json(Object.fromEntries(mods.folders()));
    // Off, on, on instead of those it can't be on with, or on and the one that shows in a shared place.
    if (url.pathname === "/switch" && request.method === "POST") {
      const { key: which, on, instead, draws } = JSON.parse(await bodyOf(request)) as { key: unknown; on: unknown; instead?: unknown; draws?: unknown };
      if (typeof which !== "string" || typeof on !== "boolean") return end(400, "It takes a key, and on");
      try {
        const clashes = mods.turn(which, on, instead === true);
        if (on && Array.isArray(draws) && clashes.length === 0) for (const place of SHARED) if (draws.includes(place)) mods.show(which, place);
        return json({ clashes });
      } catch (error) { return end(409, error instanceof Error ? error.message : String(error)); }
    }
    if (url.pathname === "/events") return open(response);
    // Is anybody looking?
    if (url.pathname === "/windows") return json(windows.size);
    if (request.method === "POST" && (url.pathname === "/install" || url.pathname === "/decline")) {
      const { id, checksum, instead } = JSON.parse(await bodyOf(request)) as { id: unknown; checksum: unknown; instead?: unknown };
      try { if (url.pathname === "/install") { const { before } = agree(home, String(id), String(checksum)); mods.installed(String(id), before === undefined, instead === true); } else decline(home, String(id)); } catch (error) { return end(409, error instanceof Error ? error.message : String(error)); }
      return end(204);
    }
    if (url.pathname === "/threads" && request.method === "POST") {
      const threads: unknown = JSON.parse(await bodyOf(request));
      if (!Array.isArray(threads)) return end(400, "Threads are a list");
      mods.hearThreads(threads);
      return end(204);
    }
    return end(404);
  };

  /** For a mod's own frame, which shows the secret path of that mod. */
  const forMod = async (request: http.IncomingMessage, response: http.ServerResponse, url: URL, { base, pages }: Way) => {
    const { end } = answers(response), [, token, id, asked] = (/^\/p\/([\w-]+)\/([a-z0-9-]+)\/(.+)$/.exec(url.pathname) ?? ["", "", "", ""]) as [string, string, string, string];
    if (!same(token, mods.token(id)) || !mods.manifest(id)) return end(404, "No such mod");
    // A mod's frame has no origin of its own, which browsers write as "null". T3 Code's page reads a list mod's styles.
    const origin = request.headers.origin ?? DESKTOP, rest = decodeURIComponent(asked);
    response.setHeader("access-control-allow-origin", pages.includes(origin) ? origin : "null");
    response.setHeader("vary", "origin");
    response.setHeader("access-control-allow-headers", "content-type");
    if (request.method === "OPTIONS") return end(204);
    if (request.method === "POST") {
      const body = await bodyOf(request);
      const input: unknown = body === "" ? undefined : JSON.parse(body);
      if (rest === "@runs") { mods.pageRuns(id); return end(204); }
      if (rest === "@error") { const { message, since, topic } = input as { message?: unknown; since?: unknown; topic?: unknown }; mods.pageFailed(id, String(message).slice(0, 500), Number(since), typeof topic === "string" ? topic : null); return end(204); }
      const call = /^@call\/([\w-]+)$/.exec(rest)?.[1];
      if (!call) return end(404);
      const part = mods.server(id);
      if (!part) return end(409, "This mod has no server part");
      // The page has given it up by now and told the reader so.
      if (Date.now() - Number(url.searchParams.get("at") ?? NaN) > TAKE_MS) return end(410, "Too late");
      response.writeHead(200, { "content-type": "application/json" }).flushHeaders();
      return void response.end(JSON.stringify(await part.call(call, input).then((value) => ({ value: value ?? null }), (error) => ({ error: error instanceof Error ? error.message : String(error) }))));
    }
    if (request.method !== "GET") return end(405);
    // Only this mod's address: nothing inside can send the reader's data away by going somewhere with it.
    const home = `${base}/p/${mods.token(id)}/${id}/`;
    if (rest === "@frame") {
      const file = url.searchParams.get("file") ?? "", { places = {} } = mods.manifest(id) ?? {};
      if (!Object.values(places).includes(file)) return end(404, "No such page");
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; script-src ${FRAME_SCRIPT}; style-src 'unsafe-inline'; frame-src ${home}; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-forms` });
      return void response.end(FRAME.replace("{file}", () => file));
    }
    if (rest === "@icons.css") return void response.writeHead(200, { "content-type": TYPES[".css"] }).end(ICONS);
    const api = Object.hasOwn(API_FILES, rest) ? API_FILES[rest] : undefined, file = api ? null : mods.file(id, rest);
    if (!api && !file) return end(404, "No such file");
    // The frame may load its own files and the hosts its manifest names, nothing else.
    const hosts = networkHosts(mods.manifest(id)!), net = hosts.map((host) => `https://${host}`).join(" "), sockets = hosts.map((host) => `wss://${host}`).join(" ");
    response.setHeader("content-security-policy", [
      "default-src 'none'", `script-src ${home} blob: 'wasm-unsafe-eval' 'unsafe-inline'`, `style-src ${home} 'unsafe-inline'`, `connect-src ${home} ${net} ${sockets}`, `img-src ${home} data: blob: ${net}`, `font-src ${home} data:`,
      `media-src ${home} data: blob: ${net}`, "worker-src blob:", "frame-src 'none'", "form-action 'none'", "base-uri 'none'", "sandbox allow-scripts allow-forms",
    ].join("; "));
    response.writeHead(200, { "content-type": TYPES[path.extname(file ?? rest)] ?? "application/octet-stream" });
    if (!file) return void response.end(api!.map((one) => fs.readFileSync(path.join(API, one), "utf8")).join("\n"));
    fs.createReadStream(file).on("error", () => response.destroy()).pipe(response);
  };

  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(options.port ?? wanted, "127.0.0.1", resolve); });
  // Without it the desktop app still has its mods.
  const front = web && (await startWeb(home, web, key, { page: forPage, mod: forMod }).catch((error) => ({ error: error instanceof Error ? error.message : String(error) })));
  return {
    web: front,
    port: (server.address() as { port: number }).port,
    mods,
    close: async () => { if (front && "close" in front) await front.close(); mods.stop(); for (const window of windows) window.end(); server.closeAllConnections(); await new Promise((done) => server.close(done)); },
  };
}
