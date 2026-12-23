/** What stands between a phone and this computer, like `tailscale serve`: it has the address, and answers by itself while nobody is behind it. */
import http from "node:http";
import net from "node:net";

export interface Between {
  readonly url: string;
  /** How many of T3 Code's own sockets are open. */
  readonly sockets: () => number;
  /** Where it hands everything to. */
  to(port: number): void;
  /** The network is gone: what was open ends. */
  cut(): void;
  /** The phone slept: nothing told it that what was open is dead. Only what is asked anew gets an answer. */
  forget(): void;
  close(): Promise<void>;
}

export async function startBetween(): Promise<Between> {
  let port = 0, age = 0;
  const open = new Set<net.Socket>(), upgraded = new Set<net.Socket>();
  const server = http.createServer((request, response) => {
    const born = age, up = http.request({ host: "127.0.0.1", port, path: request.url, method: request.method, headers: { ...request.headers, "x-forwarded-for": "100.64.0.9", "x-forwarded-host": request.headers.host }, setHost: false }, (answer) => {
      response.writeHead(answer.statusCode!, answer.headers);
      answer.on("data", (piece) => { if (born === age) response.write(piece); }).on("end", () => { if (born === age) response.end(); }).on("error", () => response.destroy());
    });
    up.on("error", () => { if (response.headersSent) response.destroy(); else response.writeHead(502).end(); });
    response.on("close", () => up.destroy());
    request.pipe(up);
  });
  server.on("upgrade", (request, socket: net.Socket, head) => {
    const up = net.connect(port, "127.0.0.1", () => { up.write(`${request.method} ${request.url} HTTP/1.1\r\n${request.rawHeaders.flatMap((value, index, all) => (index % 2 === 0 ? [`${value}: ${all[index + 1]}`] : [])).join("\r\n")}\r\n\r\n`); up.write(head); up.pipe(socket).pipe(up); upgraded.add(socket); });
    const over = () => { upgraded.delete(socket); socket.destroy(); up.destroy(); };
    for (const one of [up, socket]) one.on("error", over).on("close", over);
  });
  server.on("connection", (socket) => { open.add(socket); socket.once("close", () => open.delete(socket)); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const cut = () => { for (const socket of open) socket.destroy(); };
  return {
    url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`, sockets: () => upgraded.size, cut,
    to: (next) => { port = next; },
    forget: () => { age++; },
    close: () => new Promise((resolve) => { server.close(() => resolve()); cut(); }),
  };
}
