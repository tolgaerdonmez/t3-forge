/** Installed mods stay exactly as they were when the user agreed to them. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface Locked {
  readonly source: string;
  readonly version: string;
  readonly rights: readonly string[];
  readonly checksum: string;
  /** The branch or tag it follows; without one, what its address shows first. */
  readonly ref?: string;
}
export type Lock = Record<string, Locked>;

export const readLock = (file: string): Lock => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Lock) : {});
export function writeLock(file: string, lock: Lock) {
  fs.writeFileSync(`${file}.new`, `${JSON.stringify(lock, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(`${file}.new`, file);
}

/** Over every name and byte. A link could change what it points to later, so none is accepted. */
export function checksum(folder: string): string {
  const hash = createHash("sha256");
  const add = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(dir, entry.name), name = path.relative(folder, file).split(path.sep).join("/");
      if (entry.isDirectory()) add(file);
      else if (entry.isFile()) {
        const bytes = fs.readFileSync(file);
        hash.update(`${name}\0${bytes.length}\0`).update(bytes);
      } else throw new Error(`${name} is not an ordinary file. A mod may hold no links`);
    }
  };
  add(folder);
  return hash.digest("hex");
}
