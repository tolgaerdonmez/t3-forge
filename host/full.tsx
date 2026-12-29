/** Mods with full access: their script runs here, in T3 Code's own page, with T3 Code's own modules. */
import { createEnvironmentRpcCommand, runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentRpcInput, EnvironmentRpcSuccess, EnvironmentUnaryRpcTag } from "@t3tools/client-runtime/rpc";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WsRpcGroup } from "@t3tools/contracts/rpc";
import { type ComponentType, Fragment, type ReactNode, useSyncExternalStore } from "react";
import * as raw from "react/jsx-runtime";
import { connectionAtomRuntime } from "~/connection/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { storageKey } from "../shared/brand.ts";
import { type Place, wantsPage } from "../shared/manifest.ts";
import type { Context, ModInfo, OpenPlace } from "../shared/protocol.ts";
import { type Around, keyOf, setAround } from "./around.ts";
import { address, getState, scriptOf, subscribe } from "./hub.ts";
import { closeMod, openMod } from "./tabs.ts";
import { setInstead } from "./jsx.ts";
import { Boundary } from "./places.tsx";

type Modules = Record<string, Record<string, unknown>>;
type Component = ComponentType<Record<string, unknown>>;
/** What T3 Code gives a component of the mod in one of its places. */
export interface PlaceInput { readonly input: unknown; readonly opened: Context["opened"] | null }
/** What T3 Code's page asks its server, by T3 Code's own names. */
export type CallName = EnvironmentUnaryRpcTag;
/** What stands around it: called as T3 Code's own is, and a component may draw nothing. */
type Stands<C> = C extends (...input: infer I) => infer O ? (...input: I) => O extends ReactNode ? ReactNode : O : C extends ComponentType<infer P> ? (props: P) => ReactNode : never;
/** Everything of ours that such a mod gets. The rest is T3 Code. */
export interface T3 {
  /** Puts something around, or instead of, a component of T3 Code, or a function named in "wraps". */
  wrap<C>(target: C, around: (original: C) => Stands<C>): void;
  /** Draws one of the mod's places that says "main" in mod.json. */
  place(place: Place, component: ComponentType<PlaceInput>): void;
  /** A component that is there all the time, for what listens or hangs over the page. */
  mount(component: ComponentType): void;
  /** Shows the mod in one of its places, as its entry in the sidebar does. */
  open(place: OpenPlace): void;
  close(): void;
  /** A hook: is the mod's page, window or tab in front? */
  useIsOpen(): boolean;
  /** Asks T3 Code's server by the name of its call, as T3 Code itself does. Of this computer, unless another is named. */
  call<Name extends CallName>(name: Name, input: EnvironmentRpcInput<Name>, environmentId?: EnvironmentId): Promise<EnvironmentRpcSuccess<Name>>;
}
type Start = (t3: T3, T3: Modules) => unknown;
interface Script { readonly id: string; readonly start: Start }
declare global { interface Window { t3ForgeStart?: (id: string, start: Start) => void } }

interface Running { readonly id: string; readonly wraps: { readonly target: unknown; readonly around: (original: never) => unknown }[]; readonly places: Map<Place, Component>; readonly mounts: Component[]; stop: (() => void) | null }
const running = new Map<string, Running>();
let generation = 0, isReady = false;
const watchers = new Set<() => void>(), watch = (watcher: () => void) => { watchers.add(watcher); return () => void watchers.delete(watcher); };
const tell = () => { for (const watcher of watchers) watcher(); };

const commands = new Map<string, ReturnType<typeof createEnvironmentRpcCommand>>();
const call = async (name: string, input: unknown, environmentId: string = appAtomRegistry.get(localEnvironmentIdAtom) ?? "") => {
  if (!WsRpcGroup.requests.has(name)) throw new Error(`T3 Code has no call "${name}"`);
  const command = commands.get(name) ?? createEnvironmentRpcCommand(connectionAtomRuntime, { label: `mod:${name}`, tag: name as never });
  commands.set(name, command as never);
  const result = await runAtomCommand(appAtomRegistry, command as never, { environmentId, input } as never, { reportFailure: false });
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  return result.value;
};

/** All of them around one thing, the first mod's innermost, whichever was ready first. */
function arrange() {
  const order = getState().mods.map((mod) => mod.id), all = new Map<unknown, { id: string; around: (original: never) => unknown }[]>();
  for (const id of order) for (const { target, around } of running.get(id)?.wraps ?? []) all.set(target, [...(all.get(target) ?? []), { id, around }]);
  for (const target of new Set([...arranged, ...all.keys()])) {
    const around = all.get(target) ?? [], key = keyOf(target);
    if (key !== undefined) { setAround(key, around.map(({ id, around: put }) => guarded(id, put as never))); continue; }
    setInstead(target, around.length === 0 ? undefined : around.reduce<Component>((Original, { id, around: put }) => {
      const Own = putComponent(id, put, Original);
      if (Own === undefined) return Original;
      return (props) => <Boundary fallback={<Original {...props} />} onFail={(error) => failed(id, error)}><Own {...props} /></Boundary>;
    }, (props) => raw.jsx(target as Component, props)));
  }
  arranged = new Set(all.keys());
}
let arranged = new Set<unknown>();
/** Its function is made once; if that fails, T3 Code's stays. What it does when called is its own. */
const guarded = (id: string, put: (original: unknown) => unknown): Around => (original) => { try { return put(original) as typeof original; } catch (error) { failed(id, error); return original; } };
/** A component's wrapper is made here; one that throws leaves T3 Code's own, so it holds up nobody else's. */
const putComponent = (id: string, put: (original: never) => unknown, Original: Component): Component | undefined => {
  try { return put(Original as never) as Component; } catch (error) { failed(id, error); return undefined; }
};

const said = new Map<string, string>();
function failed(id: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error), mod = getState().mods.find((one) => one.id === id);
  console.error(`Mod ${id}:`, error);
  // Once: a part that is drawn often would say it often.
  if (!mod || said.get(id) === message) return;
  said.set(id, message);
  void fetch(address(mod, "@error"), { method: "POST", body: JSON.stringify({ message, since: loadedAt.get(id) ?? Date.now() }) }).catch(() => {});
}
const loadedAt = new Map<string, number>();

async function load({ id }: ModInfo): Promise<Running> {
  loadedAt.set(id, Date.now());
  const [page, { needs, later: lazy, calls, wraps, code }] = await Promise.all([import("./t3-modules.ts"), scriptOf(id)]);
  const modules: Modules = {}, later: string[] = [], gone: string[] = calls.filter((name) => !WsRpcGroup.requests.has(name)).map((name) => `the call "${name}"`);
  for (const key of wraps) if (!page.WRAPS.includes(key)) (page.GONE.includes(key) ? gone : later).push(key.split("#").reverse().join(" from "));
  for (const from of lazy) if (!page.T3[from]) (page.GONE.includes(from) ? gone : later).push(from);
  await Promise.all(Object.entries(needs).map(async ([from, names]) => {
    const get = page.T3[from];
    if (!get) return void (page.GONE.includes(from) ? gone : later).push(from);
    modules[from] = await get();
    for (const name of names) if (!(name in modules[from]!)) gone.push(`${name} from ${from}`);
  }));
  if (gone.length > 0) throw new Error(`It uses ${gone.join(", ")}, which this T3 Code doesn't have`);
  if (later.length > 0) throw new Error(wantsPage(later));
  const start = await new Promise<Start>((resolve, reject) => {
    const script = document.createElement("script"), broken = (event: ErrorEvent) => reject(new Error(event.message));
    window.t3ForgeStart = (_id, given) => resolve(given);
    window.addEventListener("error", broken);
    script.textContent = `window.t3ForgeStart(${JSON.stringify(id)}, (t3, T3) => {\n${code}\nreturn mod.default(t3);\n});`;
    // It runs in here, before the next line.
    document.head.append(script);
    script.remove();
    window.removeEventListener("error", broken);
    delete window.t3ForgeStart;
    reject(new Error("Its script didn't run"));
  });
  const mine: Running = { id, wraps: [], places: new Map(), mounts: [], stop: null };
  const stop = start({ wrap: (target, around) => void mine.wraps.push({ target, around: around as never }), place: (place, component) => void mine.places.set(place, component as never), mount: (component) => void mine.mounts.push(component as never), call: call as T3["call"],
    open: (place) => openMod(id, place), close: () => closeMod(id), useIsOpen: () => useSyncExternalStore(subscribe, () => { const { page, modal, front } = getState(); return page === id || modal === id || front === id; }),
  }, { ...modules, later: (from: string) => Promise.resolve(page.T3[from]!()) } as never);
  mine.stop = typeof stop === "function" ? (stop as () => void) : null;
  return mine;
}
function end(id: string) {
  const one = running.get(id);
  running.delete(id);
  try { one?.stop?.(); } catch (error) { failed(id, error); }
}

const STARTING = storageKey("starting"), SETTLED_MS = 1500, PATIENCE_MS = 2500;
/** Left behind by a window that never got past its mods. Asked once: later it is this window's own. */
const stoodStill = localStorage.getItem(STARTING) !== null;
const isFull = (mod: ModInfo) => mod.access === "full" && mod.base !== "";
/** The version of each that runs or was tried. */
const tried = new Map<string, string>();
let isBusy = false;
/** At the start of the window, and again for each that is new, edited or gone. */
async function follow() {
  const { mods, revision, isAnswered, off } = getState(), now = new Map(mods.filter(isFull).map((mod) => [mod.id, `${mod.version} ${revision[mod.id] ?? 0}`]));
  // While the hub is off, what runs goes on.
  if (isBusy || !isAnswered || off !== null) return;
  const over = [...tried.keys()].filter((id) => tried.get(id) !== now.get(id)), due = mods.filter((mod) => now.has(mod.id) && tried.get(mod.id) !== now.get(mod.id));
  if (over.length + due.length === 0) { if (!isReady) { isReady = true; tell(); } return; }
  if (stoodStill && generation === 0 && !isReady) {
    localStorage.removeItem(STARTING);
    for (const [id, version] of now) { tried.set(id, version); failed(id, new Error("T3 Code's last window stood still while it started its mods with full access, so this one runs without them. After an edit they are tried again")); }
    isReady = true;
    return tell();
  }
  isBusy = true;
  try {
    localStorage.setItem(STARTING, "1");
    for (const id of over) { tried.delete(id); said.delete(id); end(id); }
    for (const mod of due) tried.set(mod.id, now.get(mod.id)!);
    await Promise.all(due.map((mod) => load(mod).then((one) => { running.set(mod.id, one); if (mod.error) void fetch(address(mod, "@runs"), { method: "POST" }).catch(() => {}); }, (error) => failed(mod.id, error))));
    arrange();
    isReady = true; generation++;
    setTimeout(() => localStorage.removeItem(STARTING), SETTLED_MS);
  } catch (error) {
    localStorage.removeItem(STARTING);
    console.error("[mods] full access:", error);
    if (!isReady) { isReady = true; generation++; }
  } finally {
    isBusy = false;
    tell();
    void follow();
  }
}
// Reloaded or closed while it starts: that window didn't stand still. One that does never gets here.
window.addEventListener("pagehide", () => localStorage.removeItem(STARTING));
subscribe(() => void follow());

/** With such mods the page is drawn once they are ready, or after a while without them. */
const HAD = storageKey("full");
const isExpected = localStorage.getItem(HAD) !== null;
if (!isExpected) isReady = true; else setTimeout(() => { if (!isReady) { isReady = true; tell(); } }, PATIENCE_MS);
subscribe(() => { const { mods, isAnswered } = getState(); if (isAnswered) { if (mods.some(isFull)) localStorage.setItem(HAD, "1"); else localStorage.removeItem(HAD); } });
export function Gate({ children }: { children: ReactNode }) {
  const drawn = useSyncExternalStore(watch, () => (isReady ? generation : -1));
  // T3 Code keeps elements it made before. What changed around them needs them made anew.
  return drawn < 0 ? null : <Fragment key={drawn}>{children}</Fragment>;
}
export function Mounts() {
  useSyncExternalStore(watch, () => generation);
  return [...running.values()].flatMap(({ id, mounts }) => mounts.map((What, n) => <Boundary key={`${id} ${n}`} onFail={(error) => failed(id, error)}><What /></Boundary>));
}
/** A place of such a mod: its own component, in T3 Code's page. */
export function Drawn({ mod, place, input }: { mod: ModInfo; place: Place; input: unknown }) {
  useSyncExternalStore(watch, () => generation);
  const What = running.get(mod.id)?.places.get(place) as ComponentType<PlaceInput> | undefined;
  if (!What) return <p role="status" className="p-3 text-muted-foreground text-sm">{mod.error ?? `“${mod.title}” draws nothing here.`}</p>;
  return <Boundary onFail={(error) => failed(mod.id, error)} fallback={<p role="alert" className="p-3 text-destructive-foreground text-sm">{mod.error ?? `“${mod.title}” failed here.`}</p>}><What input={input} opened={getState().openedFrom[mod.id] ?? null} /></Boundary>;
}
