/** A plugin's server part, in a process of its own. It talks over the process channel, so it opens no port. */
import { type ChildProcess, fork } from "node:child_process";
import path from "node:path";
import type { Status } from "../shared/protocol.ts";

export interface ServerPartEvents {
  readonly topic: (name: string, value: unknown) => void;
  readonly status: (status: Status) => void;
  /** null: it runs again. `isOver`: it won't start again by itself. */
  readonly failed: (message: string | null, isOver?: boolean) => void;
  readonly log: (text: string) => void;
}
const CALL_LIMIT_MS = 30_000;
const RETRIES = 3;

export class ServerPart {
  #child: ChildProcess | null = null;
  #ready: PromiseWithResolvers<void> = Promise.withResolvers();
  #calls = new Map<number, PromiseWithResolvers<unknown>>();
  #next = 0;
  #stoppedAt = 0;
  #tries = 0;
  #timer: NodeJS.Timeout | null = null;
  /** Why it won't start again. */
  #over: string | null = null;
  /** The last value of every topic, for pages that open later. */
  readonly topics = new Map<string, unknown>();
  /** The files it runs: its own code and what that imports. */
  readonly files = new Set<string>();
  /** The last ones T3 Code's page told of, or null for a part that may not hear them. */
  #threads: unknown[] | null = null;
  readonly #file: string;
  readonly #data: string;
  readonly #on: ServerPartEvents;

  constructor(file: string, data: string, on: ServerPartEvents) {
    this.#file = file; this.#data = data; this.#on = on;
    this.#ready.promise.catch(() => {});
    this.#start();
  }

  #start() {
    // Only what a program needs to run: no keys that happen to be in the user's shell.
    const env = Object.fromEntries(["PATH", "HOME", "USER", "LANG", "TMPDIR", "TZ", "SystemRoot", "USERPROFILE", "APPDATA"].flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]]])));
    const child = fork(path.join(import.meta.dirname, "run-part.ts"), [this.#file, this.#data], { cwd: this.#data, env, stdio: ["ignore", "pipe", "pipe", "ipc"], execArgv: [] });
    this.#child = child;
    if (this.#threads) child.send({ threads: this.#threads });
    let last = "";
    const keep = (chunk: Buffer) => { const text = chunk.toString(); last = (last + text).slice(-4000); this.#on.log(text); };
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    child.on("message", (message: any) => {
      if (this.#child !== child || typeof message !== "object" || message === null) return;
      if (message.ready) { this.#ready.resolve(); this.#on.failed(null); setTimeout(() => { if (this.#child === child) this.#tries = 0; }, 5000).unref(); }
      else if (message.uses) this.files.add(message.uses);
      else if ("topic" in message) { this.topics.set(message.topic, message.value); this.#on.topic(message.topic, message.value); }
      else if (message.status) this.#on.status(message.status);
      else if ("call" in message) {
        const call = this.#calls.get(message.call);
        if ("error" in message) call?.reject(new Error(message.error)); else call?.resolve(message.value);
      }
    });
    child.on("error", (error) => keep(Buffer.from(String(error))));
    child.on("exit", (code, signal) => {
      if (this.#child !== child) return;
      const reason = last.split("\n").findLast((line) => /^\w*Error\b/.test(line.trim())) ?? `code ${code ?? signal}`;
      this.#child = null;
      this.#stoppedAt = Date.now();
      // The first place in the plugin's own files, as far as Node names one.
      const folder = path.dirname(this.#file), at = last.split("\n").find((line) => line.includes(`${folder}${path.sep}`)), place = at && /([^/\\]+:\d+)(?::\d+)?\)?\s*$/.exec(at)?.[1];
      const message = `The server part stopped: ${reason.trim()}${place ? ` (${place})` : ""}`;
      if (this.#tries++ < RETRIES) this.#timer = setTimeout(() => this.#start(), 500 * 2 ** this.#tries);
      else this.#over = message;
      this.#fail(message);
      this.#on.failed(message, this.#over !== null);
    });
  }
  #fail(message: string) {
    for (const call of this.#calls.values()) call.reject(new Error(message));
    this.#ready.reject(new Error(message));
    this.#ready = Promise.withResolvers();
    this.#ready.promise.catch(() => {});
  }

  hear(threads: unknown[]) { this.#threads = threads; if (this.#child?.connected) this.#child.send({ threads }); }

  /** When it stopped by itself, or null while it runs. */
  get stoppedAt() { return this.#child === null ? this.#stoppedAt : null; }
  started(): Promise<void> { return this.#ready.promise; }

  async call(name: string, input: unknown): Promise<unknown> {
    if (this.#over) throw new Error(this.#over);
    const id = ++this.#next, call = Promise.withResolvers<unknown>();
    this.#calls.set(id, call);
    const late = setTimeout(() => call.reject(new Error(`"${name}" gave no answer in ${CALL_LIMIT_MS / 1000} seconds`)), CALL_LIMIT_MS);
    try {
      await Promise.race([this.#ready.promise, call.promise]);
      this.#child?.send({ call: id, name, input });
      return await call.promise;
    } finally { clearTimeout(late); this.#calls.delete(id); }
  }

  stop() {
    this.#over = "The plugin was stopped";
    if (this.#timer) clearTimeout(this.#timer);
    const child = this.#child;
    this.#child = null;
    this.#fail(this.#over);
    child?.kill();
  }
}
