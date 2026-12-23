import fs from "node:fs";
import path from "node:path";
import type { Home } from "../hub/home.ts";
import { Failed } from "./run.ts";

/** A timer and a person may start the same thing at the same moment. */
export async function alone(home: Home, what: "update" | "upgrade", work: () => Promise<void>) {
  const file = path.join(home.root, `${what}.pid`), other = Number(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : 0);
  if (other > 0 && other !== process.pid) {
    let alive = true;
    try { process.kill(other, 0); } catch { alive = false; }
    if (alive) throw new Failed(`Another ${what} is running (${other})`);
  }
  fs.writeFileSync(file, String(process.pid));
  try { await work(); } finally { fs.rmSync(file, { force: true }); }
}
