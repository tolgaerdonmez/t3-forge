// Follows the repositories of the projects you have open threads in. It looks when git or an agent did something, not by the clock.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { plan, remove } from "./delete.js";
import { clean, judge, linesFor } from "./judge.js";
import { lookAt, Memory, repositoryOf, worktrees } from "./look.js";

/** After a look that took a second, the next one waits five, unless the reader asks. After LOOKS of them it starts over with a clean memory. */
const REST = 5, LOOKS = 500, LEAST_REST_MS = 700;
const FEW = 60;

/** @type {import("../../api/types.d.ts").ServerPart} */
export default ({ dataDir, send, status, threads: follow }) => {
  const settingsFile = path.join(dataDir, "settings.json"), sample = path.join(dataDir, "sample.json");
  const settings = (() => { try { return { trunks: {}, ...JSON.parse(fs.readFileSync(settingsFile, "utf8")) }; } catch { return { trunks: {} }; } })();
  if (fs.existsSync(sample)) {
    const { project, view } = JSON.parse(fs.readFileSync(sample, "utf8"));
    send("projects", [project]); send(`project:${project.id}`, view); status({ count: view.count });
    return { find: () => project.id, look: () => {}, prepare: () => { throw new Error("This is only a sample"); } };
  }

  /** null until T3 Code told of its threads. */
  let threads = null, asked = null, sentProjects = "";
  /** By T3 Code's project folder: the promise of what it is in git. */
  const folders = new Map();
  /** By the folder git keeps everything in. */
  const repositories = new Map();

  class Repository {
    constructor(common) {
      Object.assign(this, { common, id: createHash("sha256").update(common).digest("hex").slice(0, 16), names: new Map(), memory: new Memory(), facts: null, view: null, problem: null, watchers: new Map(), timer: null, running: null, /** Folders to ask for changed files; null for all. */ stale: null, again: false, sent: "", took: 0, endedAt: 0 });
      this.watch();
    }
    get name() { return this.names.values().next().value ?? path.basename(path.dirname(this.common)); }
    /** Only what tells of commits, branches and worktrees. Not the objects: every step of an agent writes some. */
    watch() {
      for (const [inner, recursive] of [["", false], ["refs/heads", true], ["refs/remotes", true], ["worktrees", true], ["reftable", false]]) {
        const folder = path.join(this.common, inner);
        if (this.watchers.has(inner) || !fs.existsSync(folder)) continue;
        try {
          const watcher = fs.watch(folder, { recursive }, (_event, name) => {
            // Not the index: every git status of anybody writes it.
            if (inner === "" && !/^(HEAD|packed-refs|refs|worktrees|MERGE_HEAD)$/.test(name ?? "HEAD")) return;
            if (/(\.lock|[/\\]index)$/.test(name ?? "")) return;
            this.soon(this.placeOf(inner, name));
          });
          watcher.on("error", () => { watcher.close(); this.watchers.delete(inner); });
          this.watchers.set(inner, watcher);
        } catch { /* gone again */ }
      }
    }
    /** The folder whose files may be others now, by what git wrote; "" for none, null for all. */
    placeOf(inner, name) {
      const trees = this.facts?.trees;
      if (!trees || name === null) return null;
      if (inner === "refs/heads") return trees.find(({ branch }) => branch === name.split(path.sep).join("/"))?.folder ?? "";
      if (inner === "worktrees") { try { return real(path.dirname(fs.readFileSync(path.join(this.common, inner, name.split(path.sep)[0], "gitdir"), "utf8").trim())); } catch { return ""; } }
      return inner === "" && /HEAD$/.test(name) ? (trees.find(({ main }) => main)?.folder ?? "") : "";
    }
    /** `folder`: only there. */
    soon(folder = null, least = 300) {
      if (folder === null) this.stale = null; else this.stale?.add(folder);
      if (this.running) { this.again = true; return; }
      this.timer ??= setTimeout(() => { this.timer = null; void this.look(this.stale); }, Math.max(least, this.endedAt + Math.max(LEAST_REST_MS, this.took * REST) - Date.now()));
    }
    /** One at a time. Asked for during one, another follows. */
    look(only = null) {
      clearTimeout(this.timer); this.timer = null;
      return (this.running ??= (async () => {
        const start = performance.now();
        this.again = false; this.stale = new Set();
        try {
          const [facts, trees] = await Promise.all([lookAt(this.common, this.memory, settings.trunks[this.common], { only }), worktrees(this.common)]);
          this.facts = { ...facts, trees }; this.problem = null;
          if (this.memory.looks > LOOKS) { this.memory.close(); this.memory = new Memory(); }
        } catch (error) {
          if (!fs.existsSync(this.common)) this.problem = "Its folder is gone";
          else { this.problem = clean(error.message, 300); console.error(error); }
        }
        this.took = performance.now() - start; this.endedAt = Date.now(); this.running = null;
        if (this.closed) return this.memory.close();
        this.watch();
        show();
        if (this.again) this.soon(this.stale === null ? null : "");
      })());
    }
    show() {
      this.view = this.problem ? { problem: this.problem, rows: [], count: 0 } : this.facts ? judge(this.facts, threads ?? []) : null;
      if (!this.view) return;
      const text = JSON.stringify({ ...this.view, lookedAt: undefined });
      if (text !== this.sent) { this.sent = text; send(`project:${this.id}`, this.view); }
    }
    close() { clearTimeout(this.timer); this.closed = true; if (!this.running) this.memory.close(); for (const watcher of this.watchers.values()) watcher.close(); }
  }

  function show() {
    for (const repository of repositories.values()) repository.show();
    const all = [...repositories.values()].map(({ id, name, view }) => ({ id, name: clean(name), count: view?.count ?? 0 })).sort((a, b) => (a.name < b.name ? -1 : 1));
    const text = JSON.stringify(all);
    if (text !== sentProjects) { sentProjects = text; send("projects", all); }
    tell();
  }
  let told = "";
  function tell() {
    const views = [...repositories.values()].flatMap(({ view }) => (view ? [view] : []));
    // A thread without words of its own shows nothing: what collides elsewhere isn't its business.
    const now = { count: views.reduce((sum, { count }) => sum + count, 0), threads: Object.assign({}, ...views.map((view) => (view.problem ? {} : linesFor(view)))) }, text = JSON.stringify(now);
    if (text !== told) { told = text; status(now); }
  }

  const real = (folder) => { try { return fs.realpathSync(folder); } catch { return folder; } };
  const folderOf = (thread) => thread.projectFolder ?? thread.folder;
  function place(folder) {
    if (!folders.has(folder)) folders.set(folder, repositoryOf(folder));
    return folders.get(folder);
  }
  /** The project of a folder. One T3 Code has under two names is one here. */
  async function repositoryIn(folder, name) {
    const { common, problem } = await place(folder);
    if (problem) { folders.delete(folder); return { problem }; }
    if (!repositories.has(common)) { const fresh = new Repository(common); repositories.set(common, fresh); fresh.soon(null, 0); }
    const found = repositories.get(common);
    if (name) found.names.set(folder, name);
    return found;
  }

  let states = new Map();
  /** An agent that began, ended or wrote may have left something. */
  async function hear(next) {
    threads = next;
    const open = next.filter(({ section, projectFolder }) => section !== "settled" && projectFolder), wanted = new Map(open.map((thread) => [folderOf(thread), thread.project]));
    const found = new Map(await Promise.all([...wanted].slice(0, FEW).map(async ([folder, name]) => [folder, await repositoryIn(folder, name)])));
    const kept = new Set([...found.values(), asked]);
    for (const [common, repository] of repositories) if (!kept.has(repository)) { repository.close(); repositories.delete(common); }
    const now = new Map(open.map((thread) => [thread.id, `${thread.status} ${thread.activeAt} ${thread.folder} ${thread.branch}`]));
    for (const thread of open) if (states.get(thread.id) !== now.get(thread.id)) { const repository = found.get(folderOf(thread)); if (repository instanceof Repository) repository.soon(real(thread.folder)); }
    states = now;
    show();
  }
  let hearing = Promise.resolve();
  follow((next) => { hearing = hearing.then(() => hear(next)).catch((error) => console.error(error)); });

  const byId = (id) => { const found = [...repositories.values()].find((one) => one.id === id); if (!found) throw new Error("There is no such project"); return found; };
  process.on("exit", () => { for (const { memory } of repositories.values()) memory.close(); });
  process.on("SIGTERM", () => process.exit(0));
  return {
    /** The project of the open thread, or why there is none to show. */
    async find(threadId) {
      const thread = threads?.find((one) => one.threadId === threadId);
      if (!thread) return { id: null, problem: null };
      if (!folderOf(thread)) return { id: null, problem: "This thread runs on another computer. Its branches are there" };
      const found = await repositoryIn(folderOf(thread), thread.project);
      if (!(found instanceof Repository)) return { id: null, problem: found.problem };
      asked = found; show();
      return { id: found.id, problem: null };
    },
    async look(id) { await byId(id).look(); },
    async trunk({ id, name }) {
      const repository = byId(id);
      if (name !== null && !repository.facts?.names.includes(name)) throw new Error("There is no such branch");
      if (name === null) delete settings.trunks[repository.common]; else settings.trunks[repository.common] = name;
      fs.writeFileSync(`${settingsFile}.new`, JSON.stringify(settings, null, 2), { mode: 0o600 });
      fs.renameSync(`${settingsFile}.new`, settingsFile);
      await repository.running; await repository.look();
    },
    /** What would go. Nothing goes. */
    async prepare({ id, keys }) {
      const { common } = byId(id), found = [];
      for (const key of keys) found.push(await plan(common, key, settings.trunks[common], threads).catch((error) => ({ key, refused: clean(error.message, 300) })));
      return found;
    },
    /** What the reader saw and agreed to, one after the other. */
    async remove({ id, agreed }) {
      const repository = byId(id), done = [];
      for (const one of agreed) done.push(await remove(repository.common, one, settings.trunks[repository.common], threads).then((gone) => ({ key: one.key, ...gone }), (error) => ({ key: one.key, refused: clean(error.message, 300) })));
      await repository.running; await repository.look();
      return done;
    },
  };
};
