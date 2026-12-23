/** Whose turn it is in a place that only one plugin can have. Whoever has it keeps it; only the reader, or an agent for them, gives it to another. */
import fs from "node:fs";
import { type Script, SCRIPTS } from "../shared/manifest.ts";
import type { Home } from "./home.ts";

/** Null: T3 Code alone, by choice. Nothing: nobody ever wanted the place. */
export type Chosen = Partial<Record<Script, string | null>>;

export function readChosen(home: Home): Chosen {
  try {
    const given = JSON.parse(fs.readFileSync(home.draws, "utf8")) as Record<string, unknown> | null;
    return Object.fromEntries(SCRIPTS.flatMap((place) => { const by = given?.[place]; return by === null || typeof by === "string" ? [[place, by]] : []; }));
  } catch { return {}; }
}
export function writeChosen(home: Home, chosen: Chosen) {
  fs.writeFileSync(`${home.draws}.new`, `${JSON.stringify(chosen, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(`${home.draws}.new`, home.draws);
}

/**
 * `able`: who has a file for the place, by name. `isBroken`: it is there, but nobody can say what it has.
 * A chosen one that is gone keeps the place as long as others would like to have it: none of them gets it by surprise.
 */
export function settle(by: string | null | undefined, able: readonly string[], isBroken: (id: string) => boolean): string | null | undefined {
  if (able.length > 0) return by === undefined ? able[0] : by;
  return typeof by === "string" && isBroken(by) ? by : undefined;
}
