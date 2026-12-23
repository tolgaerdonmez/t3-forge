/** Serves a built page as T3 Code's window would, and hands everything else to the test server. */
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { CONNECTION_FILE } from "../../shared/brand.ts";
import type { Connection } from "../../shared/protocol.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const isT3 = (url: string) => /^\/(api|ws|oauth|\.well-known|mcp)([/?]|$)/.test(url);

export interface Front {
  readonly url: string;
  readonly folder: string;
  /** What the hub has to be told of. The desktop app's address it knows by itself. */
  readonly origins: string[];
  connect(connection: Connection | null): void;
  /** Another built page from now on. */
  show(page: string): void;
  close(): Promise<void>;
}

/** The desktop app reads the folder itself, with the connection in it as after an update. */
export function openFolder(folder: string): Front {
  const file = path.join(folder, CONNECTION_FILE);
  return {
    url: "t3code://app", folder, origins: [],
    connect: (next) => (next ? fs.writeFileSync(file, JSON.stringify(next)) : fs.rmSync(file, { force: true })),
    show: () => { throw new Error("The desktop app reads one folder"); },
    close: async () => fs.rmSync(file, { force: true }),
  };
}

export async function startFront(first: string, t3Port: number): Promise<Front> {
  let connection: Connection | null = null, page = first;
  const server = http.createServer((request, response) => {
    const url = request.url ?? "/";
    if (isT3(url)) {
      const up = http.request({ host: "127.0.0.1", port: t3Port, path: url, method: request.method, headers: request.headers }, (answer) => { response.writeHead(answer.statusCode ?? 502, answer.headers); answer.pipe(response); });
      up.on("error", () => response.destroy());
      return void request.pipe(up);
    }
    const name = decodeURIComponent(new URL(url, "http://front").pathname);
    if (name === `/${CONNECTION_FILE}`) return void (connection ? response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(connection)) : response.writeHead(404).end());
    let file = path.join(page, name);
    if (!file.startsWith(page) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      if (path.extname(name) !== "") return void response.writeHead(404).end();
      file = path.join(page, "index.html");
    }
    response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(response);
  });
  server.on("upgrade", (request, socket, head) => {
    const up = net.connect(t3Port, "127.0.0.1", () => {
      up.write(`${request.method} ${request.url} HTTP/1.1\r\n${Object.entries(request.headers).map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n`);
      up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
  });
  // Also the ones handed over to the test server: closeAllConnections() doesn't count those, and close() would wait for them.
  const open = new Set<net.Socket>();
  server.on("connection", (socket) => { open.add(socket); socket.once("close", () => open.delete(socket)); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  return {
    url, folder: page, origins: [url],
    connect: (next) => { connection = next; },
    show: (next) => { page = next; },
    close: () => new Promise((resolve) => { server.close(() => resolve()); for (const socket of open) socket.destroy(); }),
  };
}
