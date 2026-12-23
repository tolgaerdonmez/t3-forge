/** Every plugin the hub knows: read from its folder, followed while it changes, and refused with a reason when it can't be trusted. */
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describeRights, isInnerPath, isPluginId, type Manifest, parseManifest, type Script, SCRIPTS } from "../shared/manifest.ts";
import { cleanStatus, type Drawers, type PluginInfo, type Status } from "../shared/protocol.ts";
import { readAsks } from "./asks.ts";
import { type Chosen, readChosen, settle, writeChosen } from "./draws.ts";
import type { Home } from "./home.ts";
import { checksum, readLock } from "./lock.ts";
import { ServerPart } from "./server-part.ts";

interface Plugin {
  readonly id: string;
  readonly folder: string;
  readonly installed: boolean;
  readonly manifest: Manifest | null;
  /** Why it may not run at all. */
  readonly refused: string | null;
  /** Its files as they were when it was last looked at: name to size and time. */
  stamp: Map<string, string>;
  /** What pages asked for, found or not. Only these can change what a page shows. */
  readonly asked: Set<string>;
  server: ServerPart | null;
  serverError: string | null;
  /** `topic`: what the page was told when it made the mistake. */
  pageError: { readonly message: string; readonly topic: string | null } | null;
  status: Status | null;
  watcher: fs.FSWatcher | null;
  /** Of its data, once its server part has given up. */
  dataWatcher: fs.FSWatcher | null;
  changedAt: number;
}
export type HubEvent = { readonly kind: "changed" | "status" | /** What its server part told so far counts no more. */ "forget"; readonly id: string } | { readonly kind: "topic"; readonly id: string; readonly topic: string; readonly value: unknown };

const LOG_LIMIT = 200_000, ASKED_LIMIT = 5000;
/** Not a name a plugin can have. */
const UPDATE = "@update", ASKS = "@asks", DRAWS = "@draws";

export class Plugins {
  #plugins = new Map<string, Plugin>();
  #watchers: fs.FSWatcher[] = [];
  /** What T3 Code's page told last, for parts that start later. */
  #threads: unknown[] | null = null;
  #timers = new Map<string, NodeJS.Timeout>();
  #chosen: Chosen;
  readonly #home: Home;
  readonly #tell: (event: HubEvent) => void;
  readonly #key: string;
  readonly #roots: readonly string[];

  constructor(home: Home, tell: (event: HubEvent) => void) {
    this.#home = home; this.#chosen = readChosen(home); this.#tell = tell; this.#key = home.key(); this.#roots = [home.own, ...home.config().folders, home.installed];
    for (const root of this.#roots) {
      if (!fs.existsSync(root)) continue;
      this.#watchers.push(fs.watch(root, () => this.#soon("", () => this.#scan())));
    }
    this.#watchers.push(fs.watch(home.root, (_event, name) => { 
      // Its own timer: a plain scan that comes right after must not take its place.
      if (name === path.basename(home.lockFile)) this.#soon("@installed", () => this.#scan(true));
      for (const [file, id] of [[home.updateFailed, UPDATE], [home.asks, ASKS]] as const) if (name === path.basename(file)) this.#soon(id, () => this.#tell({ kind: "changed", id }));
    }));
    this.#scan();
    // A folder that came while these began to listen, see #recheck. Without any plugin nothing else would ask for it.
    this.#soon("@recheck", () => this.#recheck(), 400);
  }

  #soon(what: string, run: () => void, ms = 60) {
    clearTimeout(this.#timers.get(what));
    this.#timers.set(what, setTimeout(run, ms));
  }

  /** Finds new and removed folders. The first folder with a name wins, so an installed plugin can't take the place of an own one. */
  #scan(recheckInstalled = false) {
    const found = new Map<string, { folder: string; installed: boolean }>();
    for (const root of this.#roots) {
      if (!fs.existsSync(root)) continue;
      for (const id of fs.readdirSync(root)) {
        const folder = path.join(root, id);
        if (id.startsWith(".") || found.has(id) || !fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
        found.set(id, { folder, installed: root === this.#home.installed });
      }
    }
    for (const [id, plugin] of this.#plugins)
      if (found.get(id)?.folder !== plugin.folder) { this.#close(plugin); this.#plugins.delete(id); this.#tell({ kind: "changed", id }); this.#soon("@recheck", () => this.#recheck(), 400); }
    for (const [id, { folder, installed }] of found) if (!this.#plugins.has(id) || (installed && recheckInstalled)) this.#load(id, folder, installed);
    // All of them first: of two that come together none is there before the other.
    this.#settle();
  }

  #able(place: Script) { return [...this.#plugins.values()].filter(({ manifest }) => manifest?.places[place] !== undefined).map(({ id }) => id).sort(); }
  #settle() {
    const before = JSON.stringify(this.#chosen), chosen: Chosen = {};
    for (const place of SCRIPTS) {
      const by = settle(this.#chosen[place], this.#able(place), (id) => this.#plugins.get(id)?.manifest === null);
      if (by !== undefined) chosen[place] = by;
    }
    this.#chosen = chosen;
    if (JSON.stringify(chosen) !== before) writeChosen(this.#home, chosen);
  }
  drawers(): Drawers {
    return Object.fromEntries(SCRIPTS.map((place) => { const could = this.#able(place), chosen = this.#chosen[place] ?? null; return [place, { by: chosen !== null && could.includes(chosen) ? chosen : null, chosen, could }]; })) as unknown as Drawers;
  }
  /** The reader's choice, or an agent's for them. Null: T3 Code alone. */
  choose(place: Script, by: string | null) {
    if (by !== null && !this.#able(place).includes(by)) throw new Error(`"${by}" has nothing for "${place}"`);
    this.#chosen = { ...this.#chosen, [place]: by };
    writeChosen(this.#home, this.#chosen);
    this.#tell({ kind: "changed", id: DRAWS });
  }

  #close(plugin: Plugin) { plugin.server?.stop(); plugin.watcher?.close(); plugin.dataWatcher?.close(); }

  #load(id: string, folder: string, installed: boolean) {
    const old = this.#plugins.get(id);
    if (old) this.#close(old);
    // Before reading: what changes from here on is found by the recheck.
    const stamp = stampOf(folder), { manifest, refused } = this.#read(id, folder, installed);
    const plugin: Plugin = { id, stamp, asked: new Set(), folder, installed, manifest, refused, server: null, serverError: null, pageError: null, status: null, watcher: null, dataWatcher: null, changedAt: Date.now() };
    this.#plugins.set(id, plugin);
    try { plugin.watcher = fs.watch(fs.realpathSync(folder), { recursive: true }, (_event, name) => this.#changed(plugin, String(name ?? ""))); } catch { /* gone again; the scan of its parent follows */ }
    this.#startServer(plugin);
    this.#tell({ kind: "changed", id });
    this.#soon("@recheck", () => this.#recheck(), 400);
  }

  /**
   * On macOS every new watcher makes Node lose what happens anywhere else in that moment, and a file written before
   * its watcher listens is told by nobody. So a while after a watcher came or went, the files themselves are asked.
   */
  #recheck() {
    this.#scan();
    for (const plugin of [...this.#plugins.values()]) {
      const now = stampOf(plugin.folder), changed = [...new Set([...now.keys(), ...plugin.stamp.keys()])].filter((file) => now.get(file) !== plugin.stamp.get(file));
      if (this.#plugins.get(plugin.id) === plugin && changed.length > 0) this.#apply(plugin, changed);
    }
  }

  #read(id: string, folder: string, installed: boolean): { manifest: Manifest | null; refused: string | null } {
    const no = (refused: string) => ({ manifest: null, refused });
    if (!isPluginId(id)) return no("The folder's name may hold only small letters, digits and dashes");
    if (installed) {
      const locked = readLock(this.#home.lockFile)[id];
      if (!locked) return no("Nobody agreed to this plugin. Install it with the command, or move it to your own plugins");
      try { if (checksum(folder) !== locked.checksum) return no("Its files changed after it was installed. Install it again, or copy it to your own plugins to edit it"); }
      catch (error) { return no(String(error)); }
    }
    let raw: unknown;
    try { raw = JSON.parse(fs.readFileSync(path.join(folder, "plugin.json"), "utf8")); }
    catch (error) { return no(`plugin.json: ${error instanceof Error ? error.message : error}`); }
    const parsed = parseManifest(raw);
    return "problems" in parsed ? no(parsed.problems.join("; ")) : { manifest: parsed.manifest, refused: null };
  }

  #startServer(plugin: Plugin) {
    plugin.server?.stop();
    plugin.dataWatcher?.close();
    plugin.dataWatcher = null;
    plugin.server = null; plugin.serverError = null; plugin.status = null;
    this.#tell({ kind: "forget", id: plugin.id });
    if (!plugin.manifest?.server) return;
    const data = path.join(this.#home.data, plugin.id);
    fs.mkdirSync(data, { recursive: true, mode: 0o700 });
    const server: ServerPart = new ServerPart(path.join(fs.realpathSync(plugin.folder), plugin.manifest.server), data, {
      topic: (topic, value) => {
        // The mistake was about the last value. If this one is no better, the page says so again.
        if (plugin.pageError?.topic === topic) { plugin.pageError = null; this.#tell({ kind: "status", id: plugin.id }); }
        this.#tell({ kind: "topic", id: plugin.id, topic, value });
      },
      status: (status) => { plugin.status = cleanStatus(status); this.#tell({ kind: "status", id: plugin.id }); },
      failed: (message, isOver = false) => {
        if (plugin.server !== server && message === null) return;
        plugin.serverError = message;
        if (message) this.log(plugin.id, message);
        this.#tell({ kind: "changed", id: plugin.id });
        if (isOver) this.#awaitRepair(plugin, data);
      },
      log: (text) => this.log(plugin.id, text),
    });
    plugin.server = server;
    if (this.#threads && follows(plugin.manifest)) server.hear(this.#threads);
  }

  /** A damaged file among its data is a common reason to stop, and its own code doesn't change when somebody repairs that. */
  #awaitRepair(plugin: Plugin, data: string) {
    const isDamaged = JSON.stringify([...stampOf(data)]);
    plugin.dataWatcher = fs.watch(data, { recursive: true }, () => this.#soon(`@data ${plugin.id}`, () => {
      // What it wrote itself before it stopped can be told late.
      if (plugin.dataWatcher === null || this.#plugins.get(plugin.id) !== plugin || JSON.stringify([...stampOf(data)]) === isDamaged) return;
      this.#startServer(plugin);
    }));
  }

  /** From T3 Code's page. */
  hearThreads(threads: unknown[]) {
    this.#threads = threads;
    for (const { manifest, server } of this.#plugins.values()) if (follows(manifest)) server?.hear(threads);
  }

  /** Several files written at once count as one change. */
  #changedFiles = new Map<string, Set<string>>();
  #changed(plugin: Plugin, file: string) {
    if (file.split(path.sep).some((part) => part.startsWith("."))) return;
    const files = this.#changedFiles.get(plugin.id) ?? new Set();
    this.#changedFiles.set(plugin.id, files.add(file));
    this.#soon(plugin.id, () => {
      this.#changedFiles.delete(plugin.id);
      if (this.#plugins.get(plugin.id) === plugin) this.#apply(plugin, [...files]);
    });
  }

  /** A plugin may write into its own folder as often as it likes: only a file somebody uses starts anything again. */
  #apply(plugin: Plugin, files: readonly string[]) {
    if (plugin.installed || plugin.refused || files.includes("plugin.json")) {
      if (fs.existsSync(plugin.folder)) this.#load(plugin.id, plugin.folder, plugin.installed);
      return this.#settle();
    }
    plugin.stamp = stampOf(plugin.folder);
    const root = fs.realpathSync(plugin.folder), { server } = plugin, stopped = server?.stoppedAt ?? null;
    // One that stopped may have missed any file; what it wrote itself before that doesn't count.
    const isNew = (file: string) => stopped !== null && (fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.mtimeMs ?? 0) > stopped;
    const forServer = server !== null && files.some((file) => server.files.has(path.join(root, file)) || isNew(file));
    if (!forServer && !files.some((file) => plugin.asked.has(file.split(path.sep).join("/")))) return;
    plugin.pageError = null;
    plugin.changedAt = Date.now();
    if (forServer) this.#startServer(plugin);
    this.#tell({ kind: "changed", id: plugin.id });
  }

  /** A secret per plugin: who has it can reach this plugin's files and server part, and nothing else. */
  token(id: string) { return createHmac("sha256", this.#key).update(id).digest("base64url"); }

  list(): PluginInfo[] {
    const drawers = this.drawers();
    const failed = fs.existsSync(this.#home.updateFailed) ? fs.readFileSync(this.#home.updateFailed, "utf8").split("\n", 1)[0]!.replace(/^# /, "") : null;
    const note: PluginInfo[] = failed === null ? [] : [{ id: UPDATE, base: "", title: "Plugins need an update", icon: "⚠", version: "", places: {}, uses: [], rights: [], error: `${failed}. Your agent finds the details in ${this.#home.updateFailed}` }];
    const asks = Object.values(readAsks(this.#home)).map((ask): PluginInfo => ({ id: `${ASKS}/${ask.id}`, base: "", title: ask.title, icon: "", version: ask.version, places: {}, uses: [], rights: [], asks: ask }));
    return [...note, ...asks, ...[...this.#plugins.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((plugin) => {
      const error = plugin.refused ?? plugin.serverError ?? plugin.pageError?.message, { manifest } = plugin, draws = SCRIPTS.filter((place) => drawers[place].by === plugin.id);
      return {
        id: plugin.id, base: `/p/${this.token(plugin.id)}/${plugin.id}`, title: manifest?.title ?? plugin.id, icon: manifest?.icon ?? "⚠", version: manifest?.version ?? "",
        places: manifest?.places ?? {}, uses: manifest?.uses ?? [], rights: manifest ? describeRights(manifest) : [], ...(manifest?.languages ? { languages: manifest.languages } : {}),
        ...(follows(manifest) ? { follows: true } : {}), ...(draws.length > 0 ? { draws } : {}), ...(plugin.status ? { status: plugin.status } : {}), ...(error ? { error } : {}),
      };
    })];
  }
  /** For the command line: where it is, too. */
  folders() { return new Map([...this.#plugins.values()].map((plugin) => [plugin.id, { folder: plugin.folder, installed: plugin.installed }])); }

  manifest(id: string) { return this.#plugins.get(id)?.manifest ?? null; }
  server(id: string) { return this.#plugins.get(id)?.server ?? null; }
  /** What server parts told last. */
  topics() { return [...this.#plugins.values()].flatMap(({ id, server }) => [...(server?.topics ?? [])].map(([topic, value]) => ({ id, topic, value }))); }

  /** The real file behind a path, or null. A link may not lead out of the plugin's folder. */
  file(id: string, inner: string): string | null {
    const plugin = this.#plugins.get(id);
    if (!plugin?.manifest || !isInnerPath(inner) || inner.split("/").some((part) => part.startsWith("."))) return null;
    if (plugin.asked.size < ASKED_LIMIT) plugin.asked.add(inner);
    try {
      const root = fs.realpathSync(plugin.folder), file = fs.realpathSync(path.join(root, inner));
      return file.startsWith(root + path.sep) && fs.statSync(file).isFile() ? file : null;
    } catch { return null; }
  }

  /** `since`: when that page was loaded. One from before the last edit speaks of what is already changed. */
  pageFailed(id: string, message: string, since: number, topic: string | null) {
    const plugin = this.#plugins.get(id);
    if (!plugin || plugin.pageError?.message === message || !(since >= plugin.changedAt)) return;
    plugin.pageError = { message, topic };
    this.log(id, message);
    this.#tell({ kind: "status", id });
  }

  log(id: string, text: string) {
    const file = path.join(this.#home.logs, `${id}.log`);
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > LOG_LIMIT) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, `${new Date().toISOString()} ${text.trimEnd()}\n`, { mode: 0o600 });
  }

  stop() {
    for (const watcher of this.#watchers) watcher.close();
    for (const timer of this.#timers.values()) clearTimeout(timer);
    for (const plugin of this.#plugins.values()) this.#close(plugin);
  }
}

const follows = (manifest: Manifest | null) => manifest?.server !== undefined && manifest.uses.includes("threads");

/** Sizes and times of a plugin's files. Hidden ones and packages don't count, as for the watcher. */
function stampOf(folder: string): Map<string, string> {
  const seen = new Map<string, string>();
  const add = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) add(file);
      else { const at = fs.statSync(file, { throwIfNoEntry: false }); seen.set(path.relative(folder, file), `${at?.size}:${at?.mtimeMs}`); }
    }
  };
  try { add(folder); } catch { /* gone, or going; the scan notices */ }
  return seen;
}
