/** Runs inside the process of one plugin's server part. See docs/plugins.md for what the part gets. */
import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const [file, dataDir] = process.argv.slice(2) as [string, string];
const tell = (message: unknown) => process.send?.(message);
process.on("disconnect", () => process.exit(0));

// The hub starts the part again when one of these changes, and for no other file.
registerHooks({ load(url, context, next) { if (url.startsWith("file:")) tell({ uses: fileURLToPath(url) }); return next(url, context); } });
const module = await import(pathToFileURL(file).href);
if (typeof module.default !== "function") throw new TypeError("The server part must export a default function");
let heard: unknown[] | null = null;
const listeners: ((threads: unknown[]) => void)[] = [];
// Before the part runs: the threads may arrive while it starts.
process.on("message", (message: { threads?: unknown[] }) => { if (message.threads) { heard = message.threads; for (const listener of listeners) listener(heard); } });

const calls = (await module.default({
  dataDir,
  /** Tells every open page. Pages that open later get the last value of a topic at once. */
  send: (topic: string, value: unknown) => tell({ topic, value }),
  status: (status: unknown) => tell({ status }),
  /** Calls back once now and again after changes in a file or folder. */
  watch: (target: string, changed: () => void) => {
    let timer: NodeJS.Timeout | undefined;
    const watcher = fs.watch(target, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(changed, 40); });
    changed();
    return () => watcher.close();
  },
  threads: (changed: (threads: unknown[]) => void) => { listeners.push(changed); if (heard) changed(heard); },
})) ?? {};

process.on("message", async (message: { call: number; name: string; input: unknown }) => {
  if (message.call === undefined) return;
  try {
    if (!Object.hasOwn(calls, message.name) || typeof calls[message.name] !== "function") throw new Error(`The server part has no "${message.name}"`);
    tell({ call: message.call, value: await calls[message.name](message.input) });
  } catch (error) {
    tell({ call: message.call, error: error instanceof Error ? error.message : String(error) });
  }
});
tell({ ready: true });
