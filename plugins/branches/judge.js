// Turns what git knows and what T3 Code knows into rows a reader understands. Pure: the same facts give the same rows.
import os from "node:os";
import { FORGOTTEN_MS } from "./look.js";

const DAY = 86_400_000;
export const BUSY = ["working", "waiting-for-you"];
const ORDER = ["collides", "open", "forgotten", "unsure", "merged", "old"];

/** Names come from strangers: no signs that turn the text around them. */
export const clean = (text, most = 120) => String(text ?? "").replace(/[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, " ").trim().slice(0, most);
/** For reading only. */
export const short = (folder) => clean(within(os.homedir(), folder) ? `~${folder.slice(os.homedir().length)}` : folder, 1000);
const within = (folder, inner) => inner === folder || inner.startsWith(`${folder}/`) || inner.startsWith(`${folder}\\`);

/**
 * The threads that belong to a branch. Where an agent works counts more than the branch T3 Code noted once: the folder
 * may have another branch by now.
 */
export function threadsOf(work, threads, trees) {
  return threads.filter((thread) => {
    if (work.tree && !work.tree.gone && thread.folder) {
      // The innermost worktree: some have theirs inside the project's folder.
      const home = trees.filter(({ folder }) => within(folder, thread.folder)).sort((a, b) => b.folder.length - a.folder.length)[0];
      if (home) return home.folder === work.tree.folder;
    }
    return work.branch !== null && !work.inTrunk && thread.branch === work.branch && !(thread.folder && trees.some(({ folder, gone }) => !gone && folder === thread.folder));
  });
}

const nice = (name) => { const last = name.split("/").at(-1).replace(/[-_]+/g, " ").trim(); return last === "" ? name : last[0].toUpperCase() + last.slice(1); };

export function judge(facts, threads, now = Date.now()) {
  const trees = facts.works.flatMap(({ tree }) => (tree ? [tree] : []));
  const rows = facts.works.map((work) => {
    const all = threadsOf(work, threads, facts.trees ?? trees), alive = all.filter(({ section }) => section !== "settled"), mine = alive.length > 0 ? alive : all;
    // A subagent's thread speaks for its branch only if nobody else does.
    const lead = mine.find(({ parent }) => parent === null) ?? mine[0], busy = all.some(({ status }) => BUSY.includes(status)), files = work.shown?.length ?? 0;
    const at = Math.max(work.at, ...alive.map(({ activeAt, askedAt }) => Date.parse(activeAt ?? askedAt ?? "") || 0)), days = Math.floor((now - at) / DAY), old = now - at >= FORGOTTEN_MS && !busy;
    const shown = lead?.title || (work.inTrunk ? `Files in ${work.branch}` : work.branch ? nice(work.branch) : `No branch: ${work.tree?.folder.split(/[/\\]/).at(-1) ?? ""}`);
    const kind = work.merged === "yes" && files === 0 && work.used !== false && !busy ? "merged"
      : old && work.merged === "maybe" && files === 0 ? "unsure"
      : old ? (work.tree || alive.length > 0 ? "forgotten" : "old")
      : work.merged === "maybe" && files === 0 ? "unsure" : "open";
    return {
      key: work.key, kind, title: clean(shown), branch: work.branch === null ? null : clean(work.branch, 250), inTrunk: work.inTrunk === true, commits: work.ahead, files, days, at, busy,
      waits: all.some(({ status }) => status === "waiting-for-you"), empty: work.ahead === 0 && work.used === false, unread: work.unread ? clean(work.unread, 200) : null, blocked: work.blocked !== null, partly: work.partly === true, gone: work.tree?.gone === true, alone: work.alone === true,
      folder: work.tree && !work.tree.main ? short(work.tree.folder) : null, partOf: (work.partOf ?? []).slice(0, 3).map((name) => clean(name)), left: work.left,
      names: (work.shown ?? []).slice(0, 50).map(({ name }) => clean(name, 300)), touched: work.touched.slice(0, 50).map((name) => clean(name, 300)),
      threads: mine.slice(0, 10).map(({ environmentId, threadId, title, link, status, parent, section }) => ({ environmentId, threadId, title: clean(title), link: clean(link, 500), status, child: parent !== null, settled: section === "settled" })),
      withTrunk: work.merged !== "no" ? [] : ((work.withFiles ?? work.intoTrunk)?.clean === false ? (work.withFiles ?? work.intoTrunk).files.slice(0, 50).map((name) => clean(name, 300)) : []),
      home: work.tree?.main === true, locked: work.tree?.locked === true, collisions: [], can: null, linked: false,
    };
  });
  const byKey = new Map(rows.map((row) => [row.key, row]));
  for (const { one, other, files } of facts.collisions) {
    const names = files.slice(0, 50).map((name) => clean(name, 300)), a = byKey.get(one), b = byKey.get(other);
    a.collisions.push({ with: other, title: b.title, files: names });
    b.collisions.push({ with: one, title: a.title, files: names });
  }
  for (const row of rows) {
    if (row.collisions.length > 0 || (row.kind === "open" && row.withTrunk.length > 0)) row.kind = "collides";
    if (row.kind === "merged" && !row.home && !row.locked) row.can = "delete";
  }
  rows.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.at - a.at || (a.key < b.key ? -1 : 1));
  // Two that collide stand together.
  for (let at = 0; at < rows.length && rows[at].kind === "collides"; at++) {
    const next = rows.findIndex((row, place) => place > at && rows[at].collisions.some((one) => one.with === row.key));
    if (next < 0) continue;
    rows.splice(at + 1, 0, ...rows.splice(next, 1));
    rows[at].linked = true;
  }
  const pairs = facts.collisions.length + rows.filter(({ kind, withTrunk }) => kind === "collides" && withTrunk.length > 0).length, forgotten = rows.filter(({ kind }) => kind === "forgotten").length;
  return { trunk: facts.trunk === null ? null : clean(facts.trunk), empty: facts.empty === true, more: facts.more, unknown: facts.unknown ?? 0, choices: facts.names.map((name) => clean(name, 250) === name ? name : null).filter(Boolean), rows, count: pairs + forgotten, pairs, forgotten };
}

const list = (files) => (files.length === 1 ? files[0] : `${files[0]} and ${files.length - 1} more`);
/** For each thread whose branch will collide: what stands above its writing box. */
export function linesFor(view) {
  const lines = {};
  for (const row of view.rows) if (row.kind === "collides") {
    const [first, ...more] = [...row.collisions, ...(row.withTrunk.length > 0 ? [{ title: view.trunk, files: row.withTrunk }] : [])], words = `Will collide with ${clean(first.title, 60)}${more.length > 0 ? ` and ${more.length} more` : `: ${clean(list(first.files.map((name) => name.split("/").at(-1))), 80)}`}`;
    for (const { threadId } of row.threads) lines[threadId] = { line: words, action: "Show" };
  }
  return lines;
}
