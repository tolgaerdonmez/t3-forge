/** Somebody else's mods on their way in. They lie in `incoming`, where nothing runs, until the user says yes in T3 Code's window. */
import fs from "node:fs";
import path from "node:path";
import { describeRights, isModId, type Manifest, networkHosts, parseManifest, warning } from "../shared/manifest.ts";
import type { Ask } from "../shared/protocol.ts";
import type { Home } from "./home.ts";
import { checksum, readLock, writeLock } from "./lock.ts";
import { VERSION } from "./version.ts";

type Asks = Readonly<Record<string, Ask>>;
export const readAsks = (home: Home): Asks => { try { return JSON.parse(fs.readFileSync(home.asks, "utf8")) as Asks; } catch { return {}; } };
function writeAsks(home: Home, asks: Asks) {
  fs.writeFileSync(`${home.asks}.new`, `${JSON.stringify(asks, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(`${home.asks}.new`, home.asks);
}

export function readManifest(folder: string): Manifest {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8")); } catch (error) { throw new Error(`mod.json: ${error instanceof Error ? error.message : error}`); }
  const parsed = parseManifest(raw, VERSION);
  if ("problems" in parsed) throw new Error(`mod.json: ${parsed.problems.join("; ")}`);
  return parsed.manifest;
}

const place = (from: string) => from.replace(/#[0-9a-f]+(?=,|$)/, ""), isSame = (one: string, other: string) => place(one) === place(other);
/** Data goes by the name alone, so a stranger's mod with a known name gets what the one before kept. */
function takesOver(home: Home, id: string, source: string, before: string | undefined): string {
  if (before !== undefined) return isSame(before, source) ? "" : ` It is from ${source}, not where the installed one came from, ${before}, and gets its data.`;
  return fs.existsSync(path.join(home.data, id)) ? " An earlier mod of this name left data here, and this one gets it." : "";
}

/** Copies the files first and looks at the copy: what is asked for is what will be installed. */
export function ask(home: Home, id: string, from: string, source: string, isOurs = false): Ask {
  const folder = path.join(home.incoming, id), fresh = path.join(home.incoming, `.${id}`);
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.mkdirSync(home.incoming, { recursive: true, mode: 0o700 });
  try {
    fs.cpSync(from, fresh, { recursive: true, verbatimSymlinks: true, filter: (file) => path.basename(file) !== ".git" });
    const manifest = readManifest(fresh), rights = describeRights(manifest), lock = readLock(home.lockFile), before = Object.hasOwn(lock, id) ? lock[id] : undefined;
    const asked: Ask = { id, title: manifest.title, version: manifest.version, source, rights, ...(before ? { before: { version: before.version, rights: before.rights } } : {}), ...(before && !isSame(before.source, source) ? { isElsewhere: true } : {}), warning: warning(manifest) + takesOver(home, id, source, before?.source), ...(!isOurs && (manifest.access || manifest.server !== undefined || networkHosts(manifest).length > 0) ? { isRisky: true } : {}), places: manifest.places, ...(manifest.conflicts ? { conflicts: manifest.conflicts } : {}), checksum: checksum(fresh) };
    fs.rmSync(folder, { recursive: true, force: true });
    fs.renameSync(fresh, folder);
    writeAsks(home, { ...readAsks(home), [id]: asked });
    return asked;
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
}

/** What only matters to updates. */
export function mark(home: Home, id: string, more: Pick<Ask, "quiet" | "files" | "ref">) { const asks = readAsks(home), asked = asks[id]; if (asked) writeAsks(home, { ...asks, [id]: { ...asked, ...more } }); }

export function decline(home: Home, id: string) {
  const { [id]: known, ...rest } = readAsks(home);
  // Only a name that was asked for: this deletes a folder.
  if (!known || !isModId(id)) return;
  writeAsks(home, rest);
  fs.rmSync(path.join(home.incoming, id), { recursive: true, force: true });
}

/** The user's yes. It counts for the files they were shown and no others. */
export function agree(home: Home, id: string, code: string): Ask {
  const asked = Object.hasOwn(readAsks(home), id) ? readAsks(home)[id] : undefined, target = path.join(home.installed, id), fresh = path.join(home.installed, `.${id}`);
  if (!asked) throw new Error(`"${id}" doesn't wait to be installed`);
  fs.rmSync(fresh, { recursive: true, force: true });
  try {
    fs.cpSync(path.join(home.incoming, id), fresh, { recursive: true, verbatimSymlinks: true });
    if (asked.checksum !== code || checksum(fresh) !== code) throw new Error("The files are other ones than those that were shown. Ask again");
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(fresh, target);
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
  writeLock(home.lockFile, { ...readLock(home.lockFile), [id]: { source: asked.source, version: asked.version, rights: asked.rights, checksum: code, ...(asked.ref ? { ref: asked.ref } : {}) } });
  decline(home, id);
  return asked;
}
