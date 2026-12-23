/** Every plugin the hub knows: read from its folder, followed while it changes, and refused with a reason when it can't be trusted. */
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describeRights, isInnerPath, isPluginId, type Manifest, parseManifest, type Place } from "../shared/manifest.ts";
import { type Clash, cleanStatus, type PluginInfo, type Status } from "../shared/protocol.ts";
import { readAsks } from "./asks.ts";
import type { Home } from "./home.ts";
import { checksum, readLock } from "./lock.ts";
import { ServerPart } from "./server-part.ts";
import { against, type Claims, claimsOf, readSwitches, settle, type Switches, turn, writeSwitches } from "./switches.ts";

/** A folder that holds one. `key`: the folder as seen from the user's, "own/clock". */
interface Found { readonly key: string; readonly id: string; readonly folder: string; readonly installed: boolean; readonly manifest: Manifest | null }
interface Plugin {
  readonly key: string;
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
const UPDATE = "@update", ASKS = "@asks", SWITCHES = "@switches";
/** A plugin that is off, in the list. */
const OFF = "@off/";

export class Plugins {
  /** Those that are on. */
  #plugins = new Map<string, Plugin>();
  /** All there are, on or off. */
  #found: ReadonlyMap<string, Found> = new Map();
  #offWatchers = new Map<string, fs.FSWatcher>();
  #watchers: fs.FSWatcher[] = [];
  /** What T3 Code's page told last, for parts that start later. */
  #threads: unknown[] | null = null;
  #timers = new Map<string, NodeJS.Timeout>();
  #switches: Switches;
  readonly #home: Home;
  readonly #tell: (event: HubEvent) => void;
  readonly #key: string;
  readonly #roots: readonly string[];

  constructor(home: Home, tell: (event: HubEvent) => void) {
    this.#home = home; this.#switches = readSwitches(home); this.#tell = tell; this.#key = home.key(); this.#roots = [home.own, ...home.config().folders, home.installed];
    for (const root of this.#roots) {
      if (!fs.existsSync(root)) continue;
      this.#watchers.push(fs.watch(root, () => this.#soon("", () => this.#scan())));
    }
    this.#watchers.push(fs.watch(home.root, (_event, name) => { 
      // Its own timer: a plain scan that comes right after must not take its place.
      if (name === path.basename(home.lockFile)) this.#soon("@installed", () => this.#scan({ installed: true }));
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

  #find(): Map<string, Found> {
    const found = new Map<string, Found>();
    for (const root of this.#roots) {
      if (!fs.existsSync(root)) continue;
      for (const id of fs.readdirSync(root).sort()) {
        const folder = path.join(root, id), inner = path.relative(this.#home.root, folder);
        if (id.startsWith(".") || !fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
        const key = (inner.startsWith("..") ? folder : inner).split(path.sep).join("/");
        found.set(key, { key, id, folder, installed: root === this.#home.installed, manifest: manifestIn(folder) });
      }
    }
    return found;
  }
  #present = () => new Map([...this.#found].map(([key, { id, manifest }]) => [key, { id, claims: manifest && claimsOf(id, manifest) }]));

  /** Finds what came, went or changed, decides who is on, and starts and stops them. `again`: one whose files changed so that it starts over. */
  #scan({ installed: recheckInstalled = false, again }: { installed?: boolean; again?: string } = {}) {
    const told = JSON.stringify([...this.#found.values()].filter(({ key }) => !this.#isOn(key)));
    this.#found = this.#find();
    this.#switch(settle(this.#switches, this.#present()));
    const on = new Map([...this.#found.values()].filter(({ key }) => this.#isOn(key)).map((one) => [one.id, one]));
    for (const [id, plugin] of this.#plugins)
      if (on.get(id)?.folder !== plugin.folder) { this.#close(plugin); this.#plugins.delete(id); this.#tell({ kind: "changed", id }); this.#soon("@recheck", () => this.#recheck(), 400); }
    for (const [id, one] of on) if (!this.#plugins.has(id) || id === again || (one.installed && recheckInstalled)) this.#load(one);
    const off = [...this.#found.values()].filter(({ key }) => !this.#isOn(key));
    for (const [key, watcher] of this.#offWatchers) if (!off.some((one) => one.key === key)) { watcher.close(); this.#offWatchers.delete(key); }
    // Nothing of these runs. Only their plugin.json counts: it may no longer want what another one has.
    for (const { key, folder } of off) if (!this.#offWatchers.has(key)) try { this.#offWatchers.set(key, fs.watch(folder, () => this.#soon("", () => this.#scan()))); } catch { /* gone again; the scan of its parent follows */ }
    if (JSON.stringify(off) !== told) this.#tell({ kind: "changed", id: SWITCHES });
  }
  #isOn = (key: string) => this.#switches.plugins[key]?.on === true;
  #switch(next: Switches) {
    if (JSON.stringify(next) === JSON.stringify(this.#switches)) return;
    this.#switches = next;
    writeSwitches(this.#home, next);
    this.#tell({ kind: "changed", id: SWITCHES });
  }
  #claims(key: string): Claims { const { id, manifest } = this.#found.get(key)!; return manifest ? claimsOf(id, manifest) : (this.#switches.plugins[key]?.claims ?? { id, list: false, beside: false, conflicts: [] }); }
  #clashes(key: string, claims: Claims): Clash[] {
    return against(this.#switches, this.#present(), key, claims).map((one) => { const { id, manifest } = this.#found.get(one.key)!; return { ...one, title: manifest?.title ?? id, places: Object.keys(manifest?.places ?? {}) as Place[] }; });
  }

  /** The reader's answer, or an agent's for them. Gives back what stands against it, and then nothing has changed. */
  turn(key: string, on: boolean, instead = false): readonly Clash[] {
    if (!this.#found.has(key)) throw new Error(`There is no "${key}"`);
    const claims = this.#claims(key), clashes = on && !instead ? this.#clashes(key, claims) : [];
    if (clashes.length > 0) return clashes;
    this.#switch(turn(this.#switches, this.#present(), key, claims, on, instead));
    this.#scan();
    return [];
  }
  /** Draws beside answers from now on. */
  beside(key: string) {
    if (!this.#isOn(key) || !this.#claims(key).beside) throw new Error(`"${key}" isn't on, or has nothing to draw there`);
    this.#switch({ ...this.#switches, beside: key });
  }
  /** Right after the reader's yes to installing it. Without `instead` it stays off beside one it can't be on with, and has nothing to ask anymore. */
  installed(id: string, isNew: boolean, instead: boolean) {
    this.#found = this.#find();
    const key = `installed/${id}`;
    // An update of one that is off leaves it off.
    if (this.#found.has(key) && (isNew || this.#switches.plugins[key]?.on !== false || instead)) this.#switch(turn(this.#switches, this.#present(), key, this.#claims(key), true, instead));
    // The lock file changed as well: once is enough.
    this.#soon("@installed", () => this.#scan({ installed: true }));
  }

  #close(plugin: Plugin) { plugin.server?.stop(); plugin.watcher?.close(); plugin.dataWatcher?.close(); }

  #load({ key, id, folder, installed }: Found) {
    const old = this.#plugins.get(id);
    if (old) this.#close(old);
    // Before reading: what changes from here on is found by the recheck.
    const stamp = stampOf(folder), { manifest, refused } = this.#read(id, folder, installed);
    const plugin: Plugin = { key, id, stamp, asked: new Set(), folder, installed, manifest, refused, server: null, serverError: null, pageError: null, status: null, watcher: null, dataWatcher: null, changedAt: Date.now() };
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
      return this.#scan({ again: plugin.id });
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
    const failed = fs.existsSync(this.#home.updateFailed) ? fs.readFileSync(this.#home.updateFailed, "utf8").split("\n", 1)[0]!.replace(/^# /, "") : null, none = { base: "", places: {}, uses: [], rights: [] };
    const note: PluginInfo[] = failed === null ? [] : [{ ...none, id: UPDATE, title: "Plugins need an update", icon: "⚠", version: "", error: `${failed}. Your agent finds the details in ${this.#home.updateFailed}` }];
    const asks = Object.values(readAsks(this.#home)).map((ask): PluginInfo => ({ ...none, id: `${ASKS}/${ask.id}`, title: ask.title, icon: "", version: ask.version, asks: ask, clashes: this.#clashes(`installed/${ask.id}`, claimsOf(ask.id, { places: ask.places ?? {}, conflicts: ask.conflicts ?? [] })) }));
    const lock = readLock(this.#home.lockFile), from = ({ id, installed }: Pick<Found, "id" | "installed">) => (installed ? { source: lock[id]?.source ?? "" } : {});
    const off = [...this.#found.values()].filter(({ key }) => !this.#isOn(key)).map((one): PluginInfo => ({
      ...none, id: `${OFF}${one.key}`, key: one.key, title: one.manifest?.title ?? one.id, icon: one.manifest?.icon ?? "⚠", version: one.manifest?.version ?? "", rights: one.manifest ? describeRights(one.manifest) : [],
      ...from(one), ...(one.manifest?.languages ? { languages: one.manifest.languages } : {}), off: { id: one.id, asks: this.#switches.plugins[one.key]?.asks === true }, clashes: this.#clashes(one.key, this.#claims(one.key)),
    }));
    const drawer = this.#switches.beside === undefined ? undefined : this.#found.get(this.#switches.beside);
    return [...note, ...asks, ...[...this.#plugins.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((plugin): PluginInfo => {
      const error = plugin.refused ?? plugin.serverError ?? plugin.pageError?.message, { manifest } = plugin, isBehind = manifest?.places.beside !== undefined && drawer !== undefined && drawer.key !== plugin.key;
      return {
        id: plugin.id, key: plugin.key, base: `/p/${this.token(plugin.id)}/${plugin.id}`, title: manifest?.title ?? plugin.id, icon: manifest?.icon ?? "⚠", version: manifest?.version ?? "",
        places: manifest?.places ?? {}, uses: manifest?.uses ?? [], rights: manifest ? describeRights(manifest) : [], ...from(plugin), ...(manifest?.languages ? { languages: manifest.languages } : {}),
        ...(follows(manifest) ? { follows: true } : {}), ...(isBehind ? { behind: drawer.manifest?.title ?? drawer.id } : {}), ...(plugin.status ? { status: plugin.status } : {}), ...(error ? { error } : {}),
      };
    }), ...off];
  }
  /** For the command line: where it is, too. */
  folders() { return new Map([...this.#found.values()].map(({ key, id, folder, installed }) => [this.#isOn(key) ? id : `${OFF}${key}`, { folder, installed }])); }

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
    for (const watcher of [...this.#watchers, ...this.#offWatchers.values()]) watcher.close();
    for (const timer of this.#timers.values()) clearTimeout(timer);
    for (const plugin of this.#plugins.values()) this.#close(plugin);
  }
}

/** What it wants, whether or not it may run. */
function manifestIn(folder: string): Manifest | null {
  try { const parsed = parseManifest(JSON.parse(fs.readFileSync(path.join(folder, "plugin.json"), "utf8"))); return "manifest" in parsed ? parsed.manifest : null; } catch { return null; }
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
