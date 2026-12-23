/** Paths that are still right after the next upgrade and in a job without a terminal. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const real = (file: string) => { try { return fs.realpathSync(file); } catch { return null; } };
/** Some version managers make a folder per terminal; npm and pnpm add one per project. */
const passes = (folder: string) => {
  const at = real(folder);
  return at === null || [os.tmpdir(), "/tmp", "/run/user"].some((short) => at.startsWith(`${real(short) ?? short}${path.sep}`)) || /fnm_multishells|node_modules[\\/]\.bin/.test(folder);
};
const foldersOf = (search: string) => [...new Set(search.split(path.delimiter))].filter((folder) => path.isAbsolute(folder) && !passes(folder));

/**
 * The Node that runs now, by a name that outlives it. Homebrew keeps each version in a folder of its own and deletes it
 * with the next upgrade; its links, in PATH or under opt/, are changed instead.
 */
export function lastingNode(running = process.execPath, search = process.env.PATH ?? ""): string {
  const target = real(running), brew = /^(.*)\/Cellar\/([^/]+)\/[^/]+\/(bin\/node)$/.exec(target ?? running);
  const names = [...foldersOf(search).map((folder) => path.join(folder, path.basename(running))), ...(brew ? [`${brew[1]}/opt/${brew[2]}/${brew[3]}`] : [])];
  return names.find((name) => name !== target && real(name) === target) ?? running;
}

/** The user's own PATH, so the jobs find git, pnpm and whatever plugins start, as a terminal does. */
export const lastingPath = (node: string, search = process.env.PATH ?? "") =>
  [...new Set([path.dirname(node), ...foldersOf(search), "/usr/bin", "/bin", "/usr/sbin", "/sbin"])].join(path.delimiter);
