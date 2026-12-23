import fs from "node:fs";
import path from "node:path";
import type { Home } from "../hub/home.ts";
import { Failed } from "./run.ts";

const fileOf = (home: Home, what: string) => path.join(home.root, `${what}.pid`);
/** Another process that does this now, or 0. */
function whoDoes(home: Home, what: string): number {
  const file = fileOf(home, what), other = Number(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : 0);
  if (!(other > 0) || other === process.pid) return 0;
  try { process.kill(other, 0); return other; } catch { return 0; }
}
/** An upgrade that was cut off, by a computer that shut down for example. */
export function readCut<T = object>(home: Home): T | null {
  if (whoDoes(home, "upgrade") > 0) return null;
  try { return JSON.parse(fs.readFileSync(home.upgrading, "utf8")) as T; } catch { return null; }
}
/** A timer and a person may start the same thing at the same moment. */
export async function alone(home: Home, what: "update" | "upgrade", work: () => Promise<void>) {
  const other = whoDoes(home, what);
  if (other > 0) throw new Failed(`Another ${what} is running (${other})`);
  fs.writeFileSync(fileOf(home, what), String(process.pid));
  try { await work(); } finally { fs.rmSync(fileOf(home, what), { force: true }); }
}
