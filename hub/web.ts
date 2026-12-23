/**
 * T3 Code's page with plugins for a browser, at one address of the user's own, like their phone's on a private network.
 * It listens on this computer only; whatever the user puts in front of it gives it that address. T3 Code's server decides who
 * is signed in. The hub's key stays here: a browser gets a path of its own instead, which works as long as its session does.
 */
import { createHmac } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";
import { CONNECTION_FILE } from "../shared/brand.ts";
import type { Home, Web } from "./home.ts";

/** Where a request came in: the hub's address as that browser knows it, and the pages that may read an answer. */
export interface Way { readonly base: string; readonly pages: readonly string[] }
export interface Routes {
  /** What T3 Code's page asks. The caller has shown that it is that page. */
  readonly page: (request: http.IncomingMessage, response: http.ServerResponse, url: URL) => Promise<void> | void;
  /** What a plugin's own frame asks, by the secret path of that plugin. */
  readonly plugin: (request: http.IncomingMessage, response: http.ServerResponse, url: URL, way: Way) => Promise<void> | void;
}

/** The same as T3 Code's DEV_PROXIED_PATH_PREFIXES. */
const isT3 = (pathname: string) => /^\/(api|ws|oauth|\.well-known|mcp)(\/|$)/.test(pathname);
const OURS = /^\/\.hub\/([\w-]{43})(\/.*)$/;
/** Plugins read threads and their server parts are programs on this computer. Whoever may not do that in T3 Code may not do it here. */
const NEEDED = ["orchestration:read", "orchestration:operate", "terminal:operate"];
/** For what a plugin's frame asks, which brings no cookie: how long T3 Code's last word about the session counts. */
const WORD_MS = 5000;
const STREAM_MS = 25_000;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".wasm": "application/wasm", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".txt": "text/plain; charset=utf-8",
};
const SHRINKS = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".wasm", ".ttf", ".txt"]);

interface Session { cookie: string; at: number; isGood: boolean }

export async function startWeb(home: Home, web: Web, key: string, routes: Routes): Promise<{ readonly port: number; readonly close: () => Promise<void> }> {
  const address = new URL(web.address), t3 = new URL(web.t3), sessions = new Map<string, Session>();

  /** T3 Code's own answer to who this is. Null also when it gives none. */
  const sessionOf = async (cookie: string | undefined): Promise<string | null> => {
    if (!cookie) return null;
    const answer = await fetch(new URL("/api/auth/session", t3), { headers: { cookie }, redirect: "error", signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (!answer) throw new Unknown();
    if (!answer.ok) { if (answer.status >= 500) throw new Unknown(); return null; }
    const said = (await answer.json().catch(() => null)) as { authenticated?: unknown; sessionId?: unknown; permissions?: unknown; scopes?: unknown } | null;
    const may = Array.isArray(said?.permissions) ? said.permissions : Array.isArray(said?.scopes) ? said.scopes : [];
    return said?.authenticated === true && typeof said.sessionId === "string" && NEEDED.every((one) => may.includes(one)) ? said.sessionId : null;
  };
  /** One per session, the same after a restart. It tells nothing about the key or the session. */
  const ticketOf = (session: string) => createHmac("sha256", key).update(`web\0${session}`).digest("base64url");
  const signedIn = async (request: http.IncomingMessage): Promise<string | null> => {
    const cookie = request.headers.cookie, session = await sessionOf(cookie);
    if (session === null) return null;
    const ticket = ticketOf(session);
    sessions.set(ticket, { cookie: cookie!, at: Date.now(), isGood: true });
    return ticket;
  };
  const stillGood = async (ticket: string): Promise<boolean> => {
    const known = sessions.get(ticket);
    if (!known) return false;
    if (Date.now() - known.at > WORD_MS) {
      known.at = Date.now();
      known.isGood = await sessionOf(known.cookie).then((session) => session !== null && ticketOf(session) === ticket, () => false);
      if (!known.isGood) sessions.delete(ticket);
    }
    return known.isGood;
  };
  /** The browser itself says which page asks. The cookie alone doesn't: every port of this computer's name gets it. */
  const isOwnPage = ({ method, headers }: http.IncomingMessage) => (headers.origin === undefined ? method === "GET" : headers.origin === address.origin) && ["same-origin", undefined].includes(headers["sec-fetch-site"] as string | undefined);

  /** Only names that lie in the folder, exactly as written there. This disk may take T3-Plugins.json for the file with the key. */
  let listed: { at: number; names: Set<string> } | null = null;
  const pageFile = (name: string): string | null => {
    const at = fs.statSync(path.join(home.page, "index.html"), { throwIfNoEntry: false })?.mtimeMs;
    if (at === undefined) return null;
    if (listed?.at !== at) listed = { at, names: new Set(fs.readdirSync(home.page, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => path.relative(home.page, path.join(one.parentPath, one.name)).split(path.sep).join("/")).filter((one) => !one.startsWith(".vite/") && one.toLowerCase() !== CONNECTION_FILE.toLowerCase())) };
    return listed.names.has(name) ? name : name.startsWith("assets/") ? null : "index.html";
  };
  const servePage = (request: http.IncomingMessage, response: http.ServerResponse, pathname: string) => {
    let name: string | null;
    try { name = pageFile(decodeURIComponent(pathname).slice(1)); } catch { return void response.writeHead(400).end(); }
    if (name === null) return void response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    const file = path.join(home.page, name), type = path.extname(name), { size, mtimeMs } = fs.statSync(file), tag = `W/"${size.toString(36)}-${Math.trunc(mtimeMs).toString(36)}"`;
    const head: http.OutgoingHttpHeaders = {
      "content-type": TYPES[type] ?? "application/octet-stream", etag: tag, vary: "accept-encoding", "x-content-type-options": "nosniff",
      "cache-control": /^assets\/.+-[\w-]{8}\.[^/]+$/.test(name) ? "public, max-age=31536000, immutable" : "no-cache",
      // As T3 Code's server sends its page: no other page puts it into a frame.
      ...(type === ".html" ? { "content-security-policy": "frame-ancestors 'none'", "x-frame-options": "DENY" } : {}),
    };
    if (request.headers["if-none-match"] === tag) return void response.writeHead(304, head).end();
    const isSmaller = SHRINKS.has(type) && /\bgzip\b/.test(String(request.headers["accept-encoding"] ?? ""));
    response.writeHead(200, isSmaller ? { ...head, "content-encoding": "gzip" } : { ...head, "content-length": size });
    if (request.method === "HEAD") return void response.end();
    const read = fs.createReadStream(file).on("error", () => response.destroy());
    if (isSmaller) read.pipe(zlib.createGzip({ level: 5 })).pipe(response); else read.pipe(response);
  };

  const toT3 = (request: http.IncomingMessage, response: http.ServerResponse) => {
    const up = http.request({ host: t3.hostname, port: t3.port, path: request.url, method: request.method, headers: request.headers, setHost: false }, (answer) => { response.writeHead(answer.statusCode ?? 502, answer.headers); answer.on("error", () => response.destroy()).pipe(response); });
    up.on("error", () => { if (response.headersSent) response.destroy(); else response.writeHead(502, { "content-type": "text/plain" }).end("T3 Code gives no answer"); });
    response.on("close", () => up.destroy());
    request.pipe(up);
  };

  const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    const end = (status: number, text = "") => void response.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }).end(text);
    // Another name for this address would mean that a web page's own domain points here.
    if (request.headers.host !== address.host) return end(403, "Wrong host");
    const url = new URL(request.url ?? "/", address.origin);
    if (isT3(url.pathname)) return toT3(request, response);
    const isConnection = url.pathname === `/${CONNECTION_FILE}`, [, ticket, rest] = OURS.exec(url.pathname) ?? [];
    if (!isConnection && ticket === undefined) return request.method === "GET" || request.method === "HEAD" ? servePage(request, response, url.pathname) : end(405);

    response.setHeader("cache-control", "no-store");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-content-type-options", "nosniff");
    const inner = new URL(rest ?? "/", "http://hub");
    inner.search = url.search;
    if (ticket !== undefined && inner.pathname.startsWith("/p/")) return (await stillGood(ticket)) ? routes.plugin(request, response, inner, { base: `${address.origin}/.hub/${ticket}`, pages: [address.origin] }) : end(401, "Not signed in");
    if (!isOwnPage(request)) return end(403, "This page may not use the hub");
    const mine = await signedIn(request);
    if (mine === null) return end(401, "Not signed in");
    if (isConnection) return void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ hub: `/.hub/${mine}`, key: "" }));
    // Signed in anew it is another one, and the page has to ask for it.
    if (mine !== ticket) return end(401, "Not this session");
    if (inner.pathname === "/events") {
      // Proxies end what is silent, and nobody else would notice that this session has ended.
      const beat = setInterval(() => void stillGood(mine).then((isGood) => { if (isGood) response.write(":\n\n"); else response.end(); }), STREAM_MS);
      response.on("close", () => clearInterval(beat));
    }
    return routes.page(request, response, inner);
  };

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error) => { if (!response.headersSent) response.writeHead(error instanceof Unknown ? 503 : ((error as { status?: number }).status ?? 500), { "content-type": "text/plain; charset=utf-8" }); response.end(String(error instanceof Error ? error.message : error)); });
  });
  const open = new Set<net.Socket>();
  server.on("connection", (socket) => { open.add(socket); socket.once("close", () => open.delete(socket)); });
  server.on("upgrade", (request, socket, head) => {
    socket.on("error", () => socket.destroy());
    // Nobody catches what is thrown in here: it would end the hub.
    if (request.headers.host !== address.host || !isT3(URL.parse(request.url ?? "/", address.origin)?.pathname ?? "")) return void socket.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
    const up = net.connect(Number(t3.port), t3.hostname, () => {
      const lines = request.rawHeaders.flatMap((value, index, all) => (index % 2 === 0 ? [`${value}: ${all[index + 1]}`] : []));
      up.write(`${request.method} ${request.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
      up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on("error", () => socket.destroy()).on("close", () => socket.destroy());
    socket.on("close", () => up.destroy());
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(web.port, "127.0.0.1", resolve); });
  return { port: (server.address() as net.AddressInfo).port, close: () => new Promise((done) => { server.close(() => done()); for (const socket of open) socket.destroy(); }) };
}
/** T3 Code couldn't be asked, which says nothing about the session. */
class Unknown extends Error { constructor() { super("T3 Code gives no answer"); } }
