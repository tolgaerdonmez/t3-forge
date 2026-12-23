// The only way to git. No shell, so a name can't become a command, and nothing here can reach a server or change your files:
// `look` reads, `scratch` writes git's notes into a folder of its own, and `change` is used by delete.js alone.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const LIMIT_MS = 25_000, MOST_OUTPUT = 64_000_000;
const CALM = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.quotePath=false", "-c", "gc.auto=0", "-c", "maintenance.auto=false"];
// No lock files that could stand in an agent's way, no question for a password, no fetching of what a partial clone left out.
const ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "none", LC_ALL: "C" };

export class GitError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

/** At most a few at a time: the computer belongs to the agents. */
const waiting = [];
let free = Math.max(2, Math.min(4, Math.floor(os.availableParallelism() / 3)));
async function turn(work) {
  if (free > 0) free--; else await new Promise((resolve) => waiting.push(resolve));
  try { return await work(); } finally { const next = waiting.shift(); if (next) next(); else free++; }
}

/** @returns {Promise<string>} what git printed */
function run(folder, args, { env = {}, input, ok = [0], limit = LIMIT_MS } = {}) {
  return turn(() => new Promise((resolve, reject) => {
    const child = spawn("git", [...CALM, "-C", folder, ...args], { env: { ...process.env, ...ENV, ...env }, stdio: ["pipe", "pipe", "pipe"], timeout: limit });
    const pieces = [];
    let size = 0, said = "";
    child.stdout.on("data", (piece) => { size += piece.length; if (size > MOST_OUTPUT) child.kill(); else pieces.push(piece); });
    child.stderr.on("data", (piece) => { said = (said + piece).slice(-2000); });
    // git may be done before it has read everything.
    child.stdin.on("error", () => {});
    child.on("error", (error) => reject(new GitError(error.code === "ENOENT" ? "Git isn't installed, or T3 Code's plugins can't find it" : error.message, error.code)));
    child.on("close", (code) => (ok.includes(code) ? resolve(Buffer.concat(pieces).toString("utf8")) : reject(new GitError(said.trim().split("\n").at(-1) || `git ${args[0]} ended with ${code ?? "a time limit"}`, code))));
    child.stdin.end(input);
  }));
}
/** What each of these commits changes, as git's patch ids: two commits with the same one make the same change. @returns [id, commit] pairs */
export function patchIds(folder, commits, { env = {} } = {}) {
  return turn(() => new Promise((resolve, reject) => {
    const settings = { env: { ...process.env, ...ENV, ...env }, timeout: LIMIT_MS };
    const changes = spawn("git", [...CALM, "-C", folder, "diff-tree", "--stdin", "-p", "-r", "--root", "--no-ext-diff", "--no-textconv", "--no-renames", "--full-index"], { ...settings, stdio: ["pipe", "pipe", "ignore"] });
    const ids = spawn("git", [...CALM, "patch-id", "--stable"], { ...settings, stdio: ["pipe", "pipe", "ignore"] });
    let said = "", failed = null;
    for (const child of [changes, ids]) { child.on("error", reject); child.stdin.on("error", () => {}); }
    changes.on("close", (code) => { failed ??= code; });
    changes.stdout.pipe(ids.stdin);
    ids.stdout.on("data", (piece) => { said += piece; });
    ids.on("close", (code) => (code === 0 && failed === 0 ? resolve(said.split("\n").filter(Boolean).map((line) => line.split(" "))) : reject(new GitError("Git couldn't tell what some commits change", code))));
    changes.stdin.end(`${commits.join("\n")}\n`);
  }));
}
export const look = run;
export const change = (folder, args) => run(folder, args, { limit: 600_000 });

/**
 * Trying a merge makes new objects. They go into a folder of our own that reads from the repository's, so nothing is added to yours.
 * @returns the settings for `look`, and how to throw the folder away
 */
export function scratch(commonDir) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "branches-")), objects = path.join(folder, "objects");
  fs.mkdirSync(objects);
  // Quoted as git wants it: a folder's name may hold the sign that separates two of them.
  const theirs = JSON.stringify(path.join(commonDir, "objects"));
  return {
    folder,
    env: { GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: theirs, GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x", GIT_AUTHOR_DATE: "2000-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2000-01-01T00:00:00Z" },
    close: () => fs.rmSync(folder, { recursive: true, force: true }),
  };
}
