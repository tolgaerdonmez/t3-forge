/** Loaded into a server before its own code: it ends when whoever started it is gone, also after a kill. */
import { isMainThread } from "node:worker_threads";

if (isMainThread) process.stdin.on("end", () => process.kill(process.pid, "SIGTERM")).on("error", () => {}).resume();
