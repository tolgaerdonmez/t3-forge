// What git knows about one repository, without an opinion. judge.js makes words of it.
import fs from "node:fs";
import path from "node:path";
import { GitError, look, patchIds, scratch } from "./git.js";

/** Newest first; what is older than these isn't looked at. */
const MOST_BRANCHES = 300;
/** Files never given to git before are read for a comparison, unless they are big or many. */
const MOST_NEW = 2000, BIG = 5_000_000;
const DAY = 86_400_000;
const lines = (text, by = "\0") => text.split(by).filter((line) => line !== "");

/** Which repository a folder belongs to, or why none. */
export async function repositoryOf(folder) {
  if (!fs.existsSync(folder)) return { problem: "Its folder is gone" };
  try {
    const [common, bare] = (await look(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir", "--is-bare-repository"])).split("\n");
    return { common: fs.realpathSync(common), bare: bare === "true" };
  } catch (error) {
    if (!(error instanceof GitError)) throw error;
    return { problem: /not a git repository/.test(error.message) ? "This project isn't in git, so it has no branches" : error.message };
  }
}

export async function worktrees(common) {
  const found = [];
  for (const block of (await look(common, ["worktree", "list", "--porcelain", "-z"])).split("\0\0")) {
    const facts = Object.fromEntries(lines(block).map((line) => { const at = line.indexOf(" "); return at < 0 ? [line, true] : [line.slice(0, at), line.slice(at + 1)]; }));
    if (!facts.worktree || facts.bare) continue;
    const gone = !fs.existsSync(facts.worktree);
    found.push({ folder: gone ? facts.worktree : fs.realpathSync(facts.worktree), listed: facts.worktree, branch: typeof facts.branch === "string" ? facts.branch.replace(/^refs\/heads\//, "") : null, head: /^0+$/.test(facts.HEAD ?? "0") ? null : facts.HEAD, main: found.length === 0, gone, locked: facts.locked !== undefined });
  }
  return found;
}

/** What isn't committed in one worktree. */
export async function uncommitted(folder, more = []) {
  const parts = lines(await look(folder, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", ...more])), files = [], ignored = [];
  for (let at = 0; at < parts.length; at++) {
    const kind = parts[at].slice(0, 2), name = parts[at].slice(3);
    if (kind === "!!") { ignored.push(name); continue; }
    files.push({ kind, name });
    // A renamed file brings its old name along.
    if (/[RC]/.test(kind)) files.push({ kind: "old", name: parts[++at] });
  }
  return { files, ignored };
}
const shown = (files) => files.filter(({ kind }) => kind !== "old");

/** The branch everything goes into. `wanted`: the reader's own choice. */
export async function trunkOf(common, names, trees, wanted) {
  const has = (name) => name && names.has(name);
  const tip = async (ref) => (await look(common, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`], { ok: [0, 1, 128] })).trim() || null;
  let name = has(wanted) ? wanted : null;
  const remote = (await look(common, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], { ok: [0, 1, 128] })).trim().replace(/^refs\/remotes\/origin\//, "");
  if (!name) {
    const usual = (await look(common, ["config", "--get", "init.defaultBranch"], { ok: [0, 1] })).trim();
    name = [remote, "main", "master", "trunk", "develop", usual, trees.find((tree) => tree.main)?.branch].find(has) ?? null;
    if (!name && remote) return { name: remote, tip: await tip(`refs/remotes/origin/${remote}`) };
  }
  if (!name) return { name: null, tip: trees.find((tree) => tree.main)?.head ?? null };
  const own = await tip(`refs/heads/${name}`);
  const theirs = await tip(`refs/remotes/origin/${name}`);
  // Merged on a server and fetched, but not pulled yet: that is in main, too.
  const ahead = theirs && theirs !== own && (await look(common, ["rev-list", "--count", `${theirs}..${own}`])).trim() === "0";
  return { name, tip: ahead ? theirs : own };
}

/** Remembers answers that can't change: they are kept by the commits they are about. */
export class Memory {
  #kept = new Map();
  #used = new Set();
  async of(key, find) {
    this.#used.add(key);
    if (!this.#kept.has(key)) this.#kept.set(key, await find());
    return this.#kept.get(key);
  }
  has(key) { return this.#kept.has(key); }
  put(key, value) { this.#used.add(key); this.#kept.set(key, value); }
  get(key) { this.#used.add(key); return this.#kept.get(key); }
  /** After a whole look: what nobody asked for is over. */
  tidy() { for (const key of this.#kept.keys()) if (!this.#used.has(key)) this.#kept.delete(key); this.#used.clear(); this.looks++; }
  looks = 0;
  /** What a commit changes, by commit. */
  patches = new Map();
  /** What git made while comparing goes on being of use, for as long as this memory. */
  scratch(common) { return (this.own ??= scratch(common)); }
  close() { this.own?.close(); this.own = null; this.#kept.clear(); }
}

/** @returns everything judge.js needs, for every branch and every worktree with work in it */
/** `only`: the worktrees whose files may have changed; null for all of them. */
export async function lookAt(common, memory, wanted, { only = null, now = Date.now() } = {}) {
  const version = await memory.of("version", async () => (await look(common, ["--version"])).replace(/^git version /, "").trim()), [major, minor] = version.split(".").map(Number);
  if (major < 2 || (major === 2 && minor < 40)) throw new GitError(`Git 2.40 or newer is needed to compare branches, this is ${version}`);
  const trees = await worktrees(common);
  const refs = lines(await look(common, ["for-each-ref", "refs/heads", "--sort=-committerdate", "--format=%(refname)%00%(objectname)%00%(committerdate:unix)%00%(upstream:track)%00"]), "\0\n").map((line) => { const [ref, tip, at, track] = line.split("\0"); return { name: ref.replace(/^refs\/heads\//, ""), tip, at: Number(at) * 1000, left: track === "[gone]" }; });
  const names = new Set(refs.map(({ name }) => name)), trunk = await trunkOf(common, names, trees, wanted);
  const base = { trunk: trunk.name, tip: trunk.tip, names: [...names].slice(0, MOST_BRANCHES), more: Math.max(0, refs.length - MOST_BRANCHES), works: [], collisions: [] };
  if (!trunk.tip) return { ...base, empty: true };

  const inFolder = new Map(trees.filter(({ branch }) => branch).map((tree) => [tree.branch, tree]));
  const works = [
    ...refs.filter(({ name }, at) => name !== trunk.name && (at < MOST_BRANCHES || inFolder.has(name))).map((ref) => ({ ...ref, key: `b:${ref.name}`, branch: ref.name, tree: inFolder.get(ref.name) ?? null })),
    // Without a branch, or files that lie in the main branch itself.
    ...await Promise.all(trees.filter(({ branch, head, gone }) => head && !gone && (branch === null || branch === trunk.name)).map(async (tree) => ({
      key: `f:${tree.folder}`, name: tree.branch, branch: tree.branch, tip: tree.head, left: false, tree, inTrunk: tree.branch !== null,
      at: await memory.of(`at ${tree.head}`, async () => Number(await look(common, ["show", "-s", "--format=%ct", tree.head])) * 1000),
    }))),
  ];
  const own = memory.scratch(common), graph = await historyOf(common, memory, trunk.tip, [...new Set(works.map(({ tip }) => tip))]);
  await Promise.all(works.map((work) => describe(common, memory, trunk.tip, graph, work, only, now)));
  const kept = works.filter((work) => !work.inTrunk || work.files.length > 0);
  await snapshots(common, memory, own, kept);
  await merges(common, memory, own, kept.flatMap((work) => (work.inTrunk ? [] : [...(work.ahead > 0 ? [[work, trunk.tip, work.tip, "intoTrunk"]] : []), ...(work.now === work.tip ? [] : [[work, trunk.tip, work.now, "withFiles"]])])));
  for (const work of kept) work.merged = await isMerged(common, memory, own, trunk.tip, work);
  // Already part of another branch, like one where everything is gathered before it goes to main.
  for (const work of kept) if (work.merged !== "yes" && work.ahead > 0) work.partOf = kept.filter((other) => other.branch && other.tip !== work.tip && graph.get(other.tip).has(work.tip)).sort((a, b) => a.ahead - b.ahead).map(({ branch }) => branch);
  const { found, unknown } = await collide(common, memory, own, kept, now), collisions = once(found, kept, graph);
  memory.tidy();
  return { ...base, works: kept, collisions, unknown };
}

/** For every tip the commits that aren't in the main branch. One question to git for all of them. */
async function historyOf(common, memory, trunk, tips) {
  return memory.of(`history ${trunk} ${tips.toSorted().join()}`, async () => {
    const parents = new Map(lines(await look(common, ["rev-list", "--parents", "--stdin"], { input: `${tips.join("\n")}\n^${trunk}\n` }), "\n").map((line) => { const [commit, ...before] = line.split(" "); return [commit, before]; }));
    return new Map(tips.map((tip) => {
      const seen = new Set(), open = [tip];
      for (let commit; (commit = open.pop()) !== undefined; ) if (parents.has(commit) && !seen.has(commit)) { seen.add(commit); open.push(...parents.get(commit)); }
      return [tip, seen];
    }));
  });
}

async function describe(common, memory, trunk, graph, work, only, now) {
  const ahead = graph.get(work.tip).size;
  Object.assign(work, { ahead, files: [], touched: [], names: new Set(), blocked: null, unread: false });
  // A branch nobody has committed on yet looks like a merged one: only git's own diary of it tells the two apart.
  if (ahead === 0 && work.branch && !work.inTrunk) work.used = await memory.of(`used ${work.branch} ${work.tip}`, async () => {
    const diary = lines(await look(common, ["reflog", "show", "--format=%gs", `refs/heads/${work.branch}`, "--"], { ok: [0, 128] }), "\n");
    return diary.length === 0 ? null : diary.some((line) => !/^branch: (Created|Reset|renamed)/i.test(line) && !/^reset:/.test(line));
  });
  if (ahead > 0) {
    const start = await memory.of(`start ${trunk} ${work.tip}`, async () => (await look(common, ["merge-base", trunk, work.tip], { ok: [0, 1] })).trim());
    // A history of its own, like that of a page's files. Git merges it with nothing.
    if (start === "") work.alone = true;
    else work.touched = await memory.of(`files ${start} ${work.tip}`, async () => lines(await look(common, ["diff", "--name-only", "--no-renames", "--no-ext-diff", "-z", start, work.tip, "--"])));
  }
  if (work.tree && !work.tree.gone) {
    try {
      const { folder } = work.tree, known = `status ${folder}`;
      const files = only && !only.has(folder) && memory.has(known) ? memory.get(known) : (await uncommitted(folder)).files;
      memory.put(known, files);
      Object.assign(work, { files, shown: shown(files), blocked: blockedBy(await gitFolder(memory, work.tree.folder)) });
    } catch (error) { if (!(error instanceof GitError)) throw error; work.unread = error.message; }
  }
  for (const { name } of work.files) { const at = fs.lstatSync(path.join(work.tree.folder, name), { throwIfNoEntry: false }); if (at?.isFile() && at.mtimeMs <= now + DAY) work.at = Math.max(work.at, at.mtimeMs); }
  work.names = new Set([...work.touched, ...work.files.map(({ name }) => name)]);
}
const gitFolder = (memory, folder) => memory.of(`dir ${folder}`, async () => (await look(folder, ["rev-parse", "--path-format=absolute", "--git-dir"])).trim());
/** Something begun that git waits to be finished. */
export const blockedBy = (dir) => ["MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "REVERT_HEAD"].find((name) => fs.existsSync(path.join(dir, name))) ?? null;

/** A commit nobody sees, with what isn't committed yet, so it can be compared like everything else. */
async function snapshots(common, memory, own, works) {
  await Promise.all(works.map(async (work, at) => {
    work.now = work.tip;
    if (work.files.length === 0 || work.blocked) return;
    const { folder } = work.tree, index = path.join(own.folder, `index-${at}`), env = { ...own.env, GIT_INDEX_FILE: index };
    const fresh = work.files.filter(({ kind }) => kind === "??");
    // Another repository inside this one ends with a slash. It can't collide.
    const names = work.files.filter(({ kind, name }) => !name.endsWith("/") && (kind !== "??" || (fresh.length <= MOST_NEW && (fs.lstatSync(path.join(folder, name), { throwIfNoEntry: false })?.size ?? 0) <= BIG))).map(({ name }) => name);
    if (names.length < work.files.length) work.partly = true;
    // The same files as last time make the same commit.
    const stamp = names.map((name) => { const file = fs.lstatSync(path.join(folder, name), { throwIfNoEntry: false }); return `${name} ${file?.size} ${file?.mtimeMs} ${file?.ctimeMs} ${file?.mode}`; }).join("\0"), key = `now ${work.tip} ${stamp}`;
    if (memory.has(key)) { work.now = memory.get(key); return; }
    try {
      await look(folder, ["read-tree", work.tip], { env });
      await look(folder, ["update-index", "--add", "--remove", "-z", "--stdin"], { env, input: names.map((name) => `${name}\0`).join("") });
      const tree = (await look(folder, ["write-tree"], { env })).trim();
      work.now = (await look(folder, ["commit-tree", tree, "-p", work.tip, "-m", "x"], { env })).trim();
      memory.put(key, work.now);
    } catch (error) { if (!(error instanceof GitError)) throw error; work.partly = true; }
  }));
}

/** Tries many merges in one go, on paper. [work, one, other, field]: the answer lands in work[field]. */
async function merges(common, memory, own, wanted) {
  const key = ([, one, other]) => `merge ${one} ${other}`;
  let open = [...new Map(wanted.filter((one) => !memory.has(key(one))).map((one) => [key(one), one])).values()];
  while (open.length > 0) {
    const part = open.slice(0, 200);
    const said = (await look(common, ["merge-tree", "--write-tree", "--stdin", "-z", "--name-only", "--no-messages"], { env: own.env, input: part.map(([, one, other]) => `${one} ${other}\n`).join(""), ok: [0, 1, 128] })).split("\0");
    let read = 0, at = 0;
    for (; read < part.length && at + 1 < said.length; read++) {
      const clean = said[at++] === "1", tree = said[at++], files = [];
      while (at < said.length && said[at] !== "") files.push(said[at++]);
      at++;
      memory.put(key(part[read]), { clean, tree, files });
    }
    // Two histories without a common start stop git. It is the first one without an answer; the others go on.
    if (read < part.length) memory.put(key(part[read++]), null);
    open = open.slice(read);
  }
  for (const one of wanted) if (one[0]) one[0][one[3]] = memory.get(key(one));
}
const treeOf = (common, memory, commit) => memory.of(`tree ${commit}`, async () => (await look(common, ["rev-parse", `${commit}^{tree}`])).trim());

/**
 * "yes": nothing in it is missing in the main branch, however it got there. "maybe": it was merged by the looks of it, but
 * main went on in the same lines, or its branch on the server is gone. "no" else.
 */
async function isMerged(common, memory, own, trunk, work) {
  if (work.inTrunk) return "no";
  if (work.ahead === 0) return "yes";
  // Merging it would change nothing: a squash, a rebase or a copy by hand brought it in.
  if (work.intoTrunk?.clean && work.intoTrunk.tree === await treeOf(common, memory, trunk)) return "yes";
  if (work.intoTrunk && !work.intoTrunk.clean && await memory.of(`same ${trunk} ${work.tip}`, () => sameChange(common, memory, own, trunk, work.tip))) return "maybe";
  return work.left ? "maybe" : "no";
}
/** Further back in main nobody looks for a branch's change. */
const MOST_BACK = 5000;
/** Is the branch's whole change, or each of its commits, in main as a commit of its own? */
async function sameChange(common, memory, own, trunk, tip) {
  try {
    const start = (await look(common, ["merge-base", trunk, tip])).trim(), list = async (to) => lines(await look(common, ["rev-list", "--no-merges", `--max-count=${MOST_BACK}`, to, `^${start}`]), "\n");
    const whole = (await look(common, ["commit-tree", `${tip}^{tree}`, "-p", start, "-m", "x"], { env: own.env })).trim(), [theirs, ours] = [await list(trunk), await list(tip)];
    // A commit never changes what it changed, so each of them is read once.
    const fresh = [whole, ...ours, ...theirs].filter((commit) => !memory.patches.has(commit));
    if (fresh.length > 0) {
      for (const commit of fresh) memory.patches.set(commit, null);
      for (const [id, commit] of await patchIds(common, fresh, own)) memory.patches.set(commit, id);
    }
    const inMain = new Set(theirs.map((commit) => memory.patches.get(commit))), has = (commit) => { const id = memory.patches.get(commit); return id !== null && inMain.has(id); };
    return has(whole) || (ours.length > 0 && ours.every(has));
  } catch (error) { if (error instanceof GitError) return false; throw error; }
}

export const FORGOTTEN_MS = 7 * DAY;
/** Which two would collide. Only work somebody is at: old branches collide with everything and say nothing. */
async function collide(common, memory, own, works, now) {
  const live = works.filter((work) => (work.merged === "no" || work.files.length > 0) && now - work.at < FORGOTTEN_MS && work.names.size > 0);
  const pairs = [];
  for (const [at, one] of live.entries()) for (const other of live.slice(at + 1)) {
    if (one.now === other.now || !meet(one.names, other.names)) continue;
    pairs.push([{ one, other }, ...[one.now, other.now].sort(), "result"]);
  }
  await merges(common, memory, own, pairs);
  // No answer isn't a good one: the reader hears of it.
  return { unknown: pairs.filter(([{ result }]) => !result).length, found: pairs.filter(([{ result }]) => result && !result.clean).map(([{ one, other, result }]) => ({ one: one.key, other: other.key, files: result.files })) };
}
/**
 * What was built on a branch collides wherever that branch does. That is one disagreement, so it is told once: with the
 * branch it comes from. With the main branch before all others.
 */
function once(collisions, works, graph) {
  const byKey = new Map(works.map((work) => [work.key, work])), same = (files, others) => files.every((name) => others.includes(name));
  const holds = (work, inner) => work.tip !== inner.tip && graph.get(work.tip).has(inner.tip);
  const told = (key, other, files) => {
    const work = byKey.get(key), against = byKey.get(other);
    // Somebody has brought the two together already.
    if (work.files.length + against.files.length === 0 && works.some((both) => holds(both, work) && holds(both, against))) return true;
    const trunk = work.withFiles ?? work.intoTrunk;
    // Whoever has main in it, or stands on it, brings main's side along.
    if (trunk?.clean === false && same(files, trunk.files) && (against.withFiles ?? against.intoTrunk)?.clean !== false) return true;
    return collisions.some(({ one, other: two, files: theirs }) => { const first = one === key ? two : two === key ? one : null; return first !== null && first !== other && holds(against, byKey.get(first)) && same(files, theirs); });
  };
  return collisions.filter(({ one, other, files }) => !told(one, other, files) && !told(other, one, files));
}
/** The same file, or a file where the other has a folder. Files git moved along with their folder are found by the trial of the merge only if they meet here. */
function meet(one, other) {
  const [few, many] = one.size < other.size ? [one, other] : [other, one];
  for (const name of few) if (many.has(name)) return true;
  const folders = (names) => { const all = new Set(); for (const name of names) for (let at = name.indexOf("/"); at > 0; at = name.indexOf("/", at + 1)) all.add(name.slice(0, at)); return all; };
  const inFew = folders(few), inMany = folders(many);
  for (const name of few) if (inMany.has(name)) return true;
  for (const name of many) if (inFew.has(name)) return true;
  return false;
}
