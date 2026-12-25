/** Every mod the hub knows: read from its folder, followed while it changes, and refused with a reason when it can't be trusted. */
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NAME } from "../shared/brand.ts";
import { describeRights, isInnerPath, isModId, type Manifest, parseManifest, type Place, SHARED, type SharedPlace } from "../shared/manifest.ts";
import { type Blocked, type Clash, cleanStatus, type ForgeNews, type FullScript, type ModInfo, type Status } from "../shared/protocol.ts";
import { blockedNow, compareVersions } from "../shared/versions.ts";
import { readAsks } from "./asks.ts";
import { compile } from "./full.ts";
import type { Home } from "./home.ts";
import { checksum, readLock } from "./lock.ts";
import { ServerPart } from "./server-part.ts";
import { VERSION } from "./version.ts";
import { against, type Claims, claimsOf, readSwitches, settle, type Switches, turn, writeSwitches } from "./switches.ts";

/** A folder that holds one. `key`: the folder as seen from the user's, "own/clock". */
interface Found { readonly key: string; readonly id: string; readonly folder: string; readonly installed: boolean; readonly manifest: Manifest | null }
interface Mod {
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
/** Not a name a mod can have. */
const UPDATE = "@update", ASKS = "@asks", SWITCHES = "@switches", NEWS = "@news";
/** A mod that is off, in the list. */
const OFF = "@off/";

export class Mods {
  /** Those that are on. */
  #mods = new Map<string, Mod>();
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

  /** Where T3 Code's sources lie, for the tool that makes such a script. */
  readonly #t3: (() => string) | undefined;

  constructor(home: Home, tell: (event: HubEvent) => void, t3?: () => string) {
    this.#t3 = t3; this.#home = home; this.#switches = readSwitches(home); this.#tell = tell; this.#key = home.key(); this.#roots = [home.own, ...home.config().folders, home.installed];
    for (const root of this.#roots) {
      if (!fs.existsSync(root)) continue;
      this.#watchers.push(fs.watch(root, () => this.#soon("", () => this.#scan())));
    }
    this.#watchers.push(fs.watch(home.root, (_event, name) => { 
      // Its own timer: a plain scan that comes right after must not take its place.
      if (name === path.basename(home.lockFile)) this.#soon("@installed", () => this.#scan({ installed: true }));
      for (const [file, id] of [[home.updateFailed, UPDATE], [home.asks, ASKS], [home.news, NEWS]] as const) if (name === path.basename(file)) this.#soon(id, () => this.#tell({ kind: "changed", id }));
    }));
    this.#scan();
    // A folder that came while these began to listen, see #recheck. Without any mod nothing else would ask for it.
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
    for (const [id, mod] of this.#mods)
      if (on.get(id)?.folder !== mod.folder) { this.#close(mod); this.#mods.delete(id); this.#tell({ kind: "changed", id }); this.#soon("@recheck", () => this.#recheck(), 400); }
    for (const [id, one] of on) if (!this.#mods.has(id) || id === again || (one.installed && recheckInstalled)) this.#load(one);
    const off = [...this.#found.values()].filter(({ key }) => !this.#isOn(key));
    for (const [key, watcher] of this.#offWatchers) if (!off.some((one) => one.key === key)) { watcher.close(); this.#offWatchers.delete(key); }
    // Nothing of these runs. Only their mod.json counts: it may no longer want what another one has.
    for (const { key, folder } of off) if (!this.#offWatchers.has(key)) try { this.#offWatchers.set(key, fs.watch(folder, () => this.#soon("", () => this.#scan()))); } catch { /* gone again; the scan of its parent follows */ }
    if (JSON.stringify(off) !== told) this.#tell({ kind: "changed", id: SWITCHES });
  }
  #isOn = (key: string) => this.#switches.mods[key]?.on === true;
  #switch(next: Switches) {
    if (JSON.stringify(next) === JSON.stringify(this.#switches)) return;
    this.#switches = next;
    writeSwitches(this.#home, next);
    this.#tell({ kind: "changed", id: SWITCHES });
  }
  #claims(key: string): Claims { const { id, manifest } = this.#found.get(key)!; return manifest ? claimsOf(id, manifest) : (this.#switches.mods[key]?.claims ?? claimsOf(id, { places: {} })); }
  #clashes(key: string, claims: Claims): Clash[] {
    return against(this.#switches, this.#present(), key, claims).map((one) => { const { id, manifest } = this.#found.get(one.key)!; return { ...one, title: manifest?.title ?? id, places: Object.keys(manifest?.places ?? {}) as Place[] }; });
  }

  /** The reader's answer, or an agent's for them. Gives back what stands against it, and then nothing has changed. */
  turn(key: string, on: boolean, instead = false): readonly Clash[] {
    if (!this.#found.has(key)) throw new Error(`There is no "${key}"`);
    const claims = this.#claims(key), clashes = on && !instead ? this.#clashes(key, claims) : [];
    if (clashes.length > 0) return clashes;
    // One that can't run doesn't take anyone's place: the others stay on, and it comes on with its error.
    const { id, folder, installed } = this.#found.get(key)!, cannotRun = on && instead && this.#read(id, folder, installed).refused !== null;
    this.#switch(turn(this.#switches, this.#present(), key, cannotRun ? claimsOf(id, { places: {} }) : claims, on, instead && !cannotRun));
    this.#scan();
    return [];
  }
  /** From now on this one shows in a place that several share. */
  show(key: string, place: SharedPlace) {
    if (!this.#isOn(key) || !this.#claims(key)[place]) throw new Error(`"${key}" isn't on, or has no "${place}"`);
    this.#switch({ ...this.#switches, [place]: key });
  }
  /** Right after the reader's yes to installing it. Without `instead` it stays off beside one it can't be on with, and has nothing to ask anymore. */
  installed(id: string, isNew: boolean, instead: boolean) {
    this.#found = this.#find();
    const key = `installed/${id}`;
    // An update of one that is off leaves it off.
    if (this.#found.has(key) && (isNew || this.#switches.mods[key]?.on !== false || instead)) this.#switch(turn(this.#switches, this.#present(), key, this.#claims(key), true, instead));
    // The lock file changed as well: once is enough.
    this.#soon("@installed", () => this.#scan({ installed: true }));
  }

  #close(mod: Mod) { mod.server?.stop(); mod.watcher?.close(); mod.dataWatcher?.close(); }

  #load({ key, id, folder, installed }: Found) {
    const old = this.#mods.get(id);
    if (old) this.#close(old);
    // Before reading: what changes from here on is found by the recheck.
    const stamp = stampOf(folder), { manifest, refused } = this.#read(id, folder, installed);
    const mod: Mod = { key, id, stamp, asked: new Set(), folder, installed, manifest, refused, server: null, serverError: null, pageError: null, status: null, watcher: null, dataWatcher: null, changedAt: Date.now() };
    this.#mods.set(id, mod);
    try { mod.watcher = fs.watch(fs.realpathSync(folder), { recursive: true }, (_event, name) => this.#changed(mod, String(name ?? ""))); } catch { /* gone again; the scan of its parent follows */ }
    this.#startServer(mod);
    this.#tell({ kind: "changed", id });
    this.#soon("@recheck", () => this.#recheck(), 400);
  }

  /**
   * On macOS every new watcher makes Node lose what happens anywhere else in that moment, and a file written before
   * its watcher listens is told by nobody. So a while after a watcher came or went, the files themselves are asked.
   */
  #recheck() {
    this.#scan();
    for (const mod of [...this.#mods.values()]) {
      const now = stampOf(mod.folder), changed = [...new Set([...now.keys(), ...mod.stamp.keys()])].filter((file) => now.get(file) !== mod.stamp.get(file));
      if (this.#mods.get(mod.id) === mod && changed.length > 0) this.#apply(mod, changed);
    }
  }

  #read(id: string, folder: string, installed: boolean): { manifest: Manifest | null; refused: string | null } {
    const no = (refused: string) => ({ manifest: null, refused });
    if (!isModId(id)) return no("The folder's name may hold only small letters, digits and dashes");
    if (installed) {
      const locked = readLock(this.#home.lockFile)[id];
      if (!locked) return no("Nobody agreed to this mod, so it doesn't run. Install it from where it came, or delete its folder");
      try { if (checksum(folder) !== locked.checksum) return no("Its files changed after it was installed, so it doesn't run. Look at what changed, then install it again or remove it"); }
      catch (error) { return no(String(error)); }
    }
    let raw: unknown;
    try { raw = JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8")); }
    catch (error) { return no(`mod.json: ${error instanceof Error ? error.message : error}`); }
    const parsed = parseManifest(raw, VERSION);
    return "problems" in parsed ? no(parsed.problems.join("; ")) : { manifest: parsed.manifest, refused: null };
  }

  #startServer(mod: Mod) {
    mod.server?.stop();
    mod.dataWatcher?.close();
    mod.dataWatcher = null;
    mod.server = null; mod.serverError = null; mod.status = null;
    this.#tell({ kind: "forget", id: mod.id });
    if (!mod.manifest?.server) return;
    const data = path.join(this.#home.data, mod.id);
    fs.mkdirSync(data, { recursive: true, mode: 0o700 });
    const server: ServerPart = new ServerPart(path.join(fs.realpathSync(mod.folder), mod.manifest.server), data, {
      topic: (topic, value) => {
        // The mistake was about the last value. If this one is no better, the page says so again.
        if (mod.pageError?.topic === topic) { mod.pageError = null; this.#tell({ kind: "status", id: mod.id }); }
        this.#tell({ kind: "topic", id: mod.id, topic, value });
      },
      status: (status) => { mod.status = cleanStatus(status); this.#tell({ kind: "status", id: mod.id }); },
      failed: (message, isOver = false) => {
        if (mod.server !== server && message === null) return;
        mod.serverError = message;
        if (message) this.log(mod.id, message);
        this.#tell({ kind: "changed", id: mod.id });
        if (isOver) this.#awaitRepair(mod, data);
      },
      log: (text) => this.log(mod.id, text),
    });
    mod.server = server;
    if (this.#threads && follows(mod.manifest)) server.hear(this.#threads);
  }

  /** A damaged file among its data is a common reason to stop, and its own code doesn't change when somebody repairs that. */
  #awaitRepair(mod: Mod, data: string) {
    const isDamaged = JSON.stringify([...stampOf(data)]);
    mod.dataWatcher = fs.watch(data, { recursive: true }, () => this.#soon(`@data ${mod.id}`, () => {
      // What it wrote itself before it stopped can be told late.
      if (mod.dataWatcher === null || this.#mods.get(mod.id) !== mod || JSON.stringify([...stampOf(data)]) === isDamaged) return;
      this.#startServer(mod);
    }));
  }

  /** From T3 Code's page. */
  hearThreads(threads: unknown[]) {
    this.#threads = threads;
    for (const { manifest, server } of this.#mods.values()) if (follows(manifest)) server?.hear(threads);
  }

  /** Several files written at once count as one change. */
  #changedFiles = new Map<string, Set<string>>();
  #changed(mod: Mod, file: string) {
    if (file.split(path.sep).some((part) => part.startsWith("."))) return;
    const files = this.#changedFiles.get(mod.id) ?? new Set();
    this.#changedFiles.set(mod.id, files.add(file));
    this.#soon(mod.id, () => {
      this.#changedFiles.delete(mod.id);
      if (this.#mods.get(mod.id) === mod) this.#apply(mod, [...files]);
    });
  }

  /** A mod may write into its own folder as often as it likes: only a file somebody uses starts anything again. */
  #apply(mod: Mod, files: readonly string[]) {
    const current = stampOf(mod.folder);
    // One save can bring the watcher more than one event; a file whose stamp did not change is the same change.
    const changed = new Set<string>(files.filter((file) => current.get(file) !== mod.stamp.get(file)));
    for (const [file, stamp] of current) if (mod.stamp.get(file) !== stamp) changed.add(file);
    for (const file of mod.stamp.keys()) if (!current.has(file)) changed.add(file);
    if (changed.size === 0) return;
    if (mod.installed || mod.refused || changed.has("mod.json")) {
      return this.#scan({ again: mod.id });
    }
    mod.stamp = current;
    const root = fs.realpathSync(mod.folder), { server } = mod, stopped = server?.stoppedAt ?? null;
    // One that stopped may have missed any file; what it wrote itself before that doesn't count.
    const isNew = (file: string) => stopped !== null && (fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.mtimeMs ?? 0) > stopped;
    const forServer = server !== null && [...changed].some((file) => server.files.has(path.join(root, file)) || isNew(file));
    if (!forServer && ![...changed].some((file) => mod.asked.has(file.split(path.sep).join("/")))) return;
    mod.pageError = null;
    mod.changedAt = Date.now();
    if (forServer) this.#startServer(mod);
    this.#tell({ kind: "changed", id: mod.id });
  }

  /** A secret per mod: who has it can reach this mod's files and server part, and nothing else. */
  token(id: string) { return createHmac("sha256", this.#key).update(id).digest("base64url"); }

  list(): ModInfo[] {
    const failed = fs.existsSync(this.#home.updateFailed) ? fs.readFileSync(this.#home.updateFailed, "utf8").split("\n", 1)[0]!.replace(/^# /, "") : null, none = { base: "", places: {}, uses: [], rights: [] };
    const { news, blocked } = this.#news(), newer = news && !news.failed ? news : null;
    const note: ModInfo[] = [
      // The way out, if there is one, instead of what broke.
      ...(failed === null ? [] : [{ ...none, id: UPDATE, title: "Mods need an update", icon: "⚠", version: "", error: newer ? `${NAME} ${newer.version} is out, made for T3 Code ${newer.t3}. Your agent can bring it` : `${failed}. Your agent finds the details in ${this.#home.updateFailed}` }]),
    ];
    const asks = Object.values(readAsks(this.#home)).map((ask): ModInfo => ({ ...none, id: `${ASKS}/${ask.id}`, title: ask.title, icon: "", version: ask.version, asks: ask, clashes: this.#clashes(`installed/${ask.id}`, claimsOf(ask.id, { places: ask.places ?? {}, conflicts: ask.conflicts ?? [] })) }));
    const lock = readLock(this.#home.lockFile), from = ({ id, installed }: Pick<Found, "id" | "installed">) => (installed ? { source: lock[id]?.source ?? "", ...(Object.hasOwn(blocked, id) ? { blocked: blocked[id]! } : {}) } : {});
    const off = [...this.#found.values()].filter(({ key }) => !this.#isOn(key)).map((one): ModInfo => {
      const shown = one.manifest ?? labelsIn(one.folder);
      return {
        ...none, id: `${OFF}${one.key}`, key: one.key, title: shown?.title ?? one.id, icon: shown?.icon ?? "⚠", version: shown?.version ?? "", rights: one.manifest ? describeRights(one.manifest) : [],
        ...from(one), ...(one.manifest?.languages ? { languages: one.manifest.languages } : {}), off: { id: one.id, asks: this.#switches.mods[one.key]?.asks === true }, clashes: this.#clashes(one.key, this.#claims(one.key)),
      };
    });
    const behind = ({ key, manifest }: Mod) => Object.fromEntries(SHARED.flatMap((place) => { const other = this.#switches[place], one = other === undefined || other === key ? undefined : this.#found.get(other); return manifest?.places[place] !== undefined && one ? [[place, one.manifest?.title ?? one.id]] : []; }));
    return [...note, ...asks, ...[...this.#mods.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((mod): ModInfo => {
      const error = mod.refused ?? mod.serverError ?? mod.pageError?.message, { manifest } = mod, others = behind(mod);
      return {
        id: mod.id, key: mod.key, base: `/p/${this.token(mod.id)}/${mod.id}`, title: manifest?.title ?? mod.id, icon: manifest?.icon ?? "⚠", version: manifest?.version ?? "",
        places: manifest?.places ?? {}, uses: manifest?.uses ?? [], ...(manifest?.access ? { access: manifest.access } : {}), rights: manifest ? describeRights(manifest) : [], ...from(mod), ...(manifest?.languages ? { languages: manifest.languages } : {}),
        ...(follows(manifest) ? { follows: true } : {}), ...(Object.keys(others).length > 0 ? { behind: others } : {}), ...(mod.status ? { status: mod.status } : {}), ...(error ? { error } : {}),
      };
    }), ...off, ...(this.#found.size > 0 ? [{ ...none, id: NEWS, title: NAME, icon: "", version: VERSION, forge: { version: VERSION, news } }] : [])];
  }
  #news(): { readonly news: ForgeNews | null; readonly blocked: Readonly<Record<string, Blocked>> } {
    try {
      const { forge, refused, lookedAt } = JSON.parse(fs.readFileSync(this.#home.news, "utf8")) as { forge: ForgeNews | null; refused?: Record<string, Blocked>; lookedAt: string }, news = forge && compareVersions(forge.version, VERSION) > 0 ? forge : null;
      return { news, blocked: blockedNow(refused, VERSION, news, Date.parse(lookedAt) > 0) };
    } catch { return { news: null, blocked: {} }; }
  }
  /** For the command line: where it is, too. */
  folders() { return new Map([...this.#found.values()].map(({ key, id, folder, installed }) => [this.#isOn(key) ? id : `${OFF}${key}`, { folder, installed }])); }

  /** The script of a mod with full access, null for every other one. */
  async full(id: string): Promise<(FullScript & { readonly wraps: readonly string[] }) | null> {
    const mod = this.#mods.get(id), main = mod?.manifest?.main;
    if (!mod || main === undefined) return null;
    if (!this.#t3) throw new Error("T3 Code's sources aren't here, and its tool makes the script. Run: node cli/main.ts update");
    for (const file of mod.stamp.keys()) if (SOURCES.test(file)) mod.asked.add(file.split(path.sep).join("/"));
    try { return { ...(await compile(mod.folder, main, this.#t3())), wraps: mod.manifest!.wraps ?? [] }; }
    catch (error) { this.pageFailed(id, error instanceof Error ? error.message : String(error), Date.now(), null); throw error; }
  }
  manifest(id: string) { return this.#mods.get(id)?.manifest ?? null; }
  server(id: string) { return this.#mods.get(id)?.server ?? null; }
  /** What server parts told last. */
  topics() { return [...this.#mods.values()].flatMap(({ id, server }) => [...(server?.topics ?? [])].map(([topic, value]) => ({ id, topic, value }))); }

  /** The real file behind a path, or null. A link may not lead out of the mod's folder. */
  file(id: string, inner: string): string | null {
    const mod = this.#mods.get(id);
    if (!mod?.manifest || !isInnerPath(inner) || inner.split("/").some((part) => part.startsWith("."))) return null;
    if (mod.asked.size < ASKED_LIMIT) mod.asked.add(inner);
    try {
      const root = fs.realpathSync(mod.folder), file = fs.realpathSync(path.join(root, inner));
      return file.startsWith(root + path.sep) && fs.statSync(file).isFile() ? file : null;
    } catch { return null; }
  }

  /** `since`: when that page was loaded. One from before the last edit speaks of what is already changed. */
  pageFailed(id: string, message: string, since: number, topic: string | null) {
    const mod = this.#mods.get(id);
    if (!mod || mod.pageError?.message === message || !(since >= mod.changedAt)) return;
    mod.pageError = { message, topic };
    this.log(id, message);
    this.#tell({ kind: "status", id });
  }

  /** The script of one with full access started. What an earlier page said of it may be over: that one was built without what it wants. */
  pageRuns(id: string) {
    const mod = this.#mods.get(id);
    if (!mod?.manifest?.access || !mod.pageError) return;
    mod.pageError = null;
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
    for (const mod of this.#mods.values()) this.#close(mod);
  }
}

/** What it wants, whether or not it may run. */
function manifestIn(folder: string): Manifest | null {
  try { const parsed = parseManifest(JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8")), VERSION); return "manifest" in parsed ? parsed.manifest : null; } catch { return null; }
}
/** What an off row shows: a manifest that needs a newer version still has a title, icon and version to show. */
function labelsIn(folder: string): Manifest | null {
  try { const parsed = parseManifest(JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8"))); return "manifest" in parsed ? parsed.manifest : null; } catch { return null; }
}
/** What a script may be made of. */
const SOURCES = /\.(tsx?|jsx?|mjs|css|svg|png|jpg|webp|gif|woff2)$/;
const follows = (manifest: Manifest | null) => manifest?.server !== undefined && manifest.uses.includes("threads");

/** Sizes and times of a mod's files. Hidden ones and packages don't count, as for the watcher. */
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
