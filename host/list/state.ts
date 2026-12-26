/** The list mod's last answer, and T3 Code's own list it was given. Imported by T3 Code's list code, so it stays free of components. */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { adjacentGroupMembers } from "@t3tools/client-runtime/state/thread-groups";
import { useMemo, useSyncExternalStore } from "react";
import { storageKey } from "../../shared/brand.ts";
import { type Move, type Section, SECTIONS, type ThreadRef, type ToMod } from "../../shared/protocol.ts";
import { type Answer, arrange, type Drop, NO_ANSWER, type Sections, withMove, withoutOrder } from "./arrange.ts";

interface ListState extends Answer { readonly css: string; readonly error: string | null }
const NOTHING: ListState = { ...NO_ANSWER, css: "", error: null };
let state = NOTHING;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
export function setList(patch: Partial<ListState> | null) {
  if (patch === null && state === NOTHING) return;
  state = patch === null ? NOTHING : { ...state, ...patch };
  for (const listener of listeners) listener();
}

/** What the mod's worker hears from the reader's hand. */
let tell: (message: ToMod) => void = () => {};
/** Rows the reader moved, until an answer knows of them: an older one must not put them back for a moment. */
let moves: { readonly move: Move; readonly count: number }[] = [], count = 0;
/** An answer that came while a row is held. Under the hand nothing changes. */
let isHeld = false, late: (() => void) | null = null;
export function connect(next: typeof tell) { tell = next; moves = []; return () => { tell = () => {}; moves = []; }; }
export function takeAnswer(answer: Answer, known: number) {
  const take = () => {
    moves = moves.filter((one) => one.count > known);
    setList({ ...answer, order: moves.reduce((order, { move }) => withMove(order, move), answer.order), error: null });
  };
  if (isHeld) late = take; else take();
}
export function hold(next: boolean) { isHeld = next; if (!next) { late?.(); late = null; } }
export function moveRow(move: Move) {
  moves.push({ move, count: ++count });
  setList({ order: withMove(state.order, move) });
  tell({ t3: "moved", value: move, count });
}
export const pickEntry = (entry: string, thread: string) => tell({ t3: "picked", entry, thread });
export const itemOf = (id: string) => state.items.get(id);
export const jumpsNow = () => state.jumps;
export const rankOf = (id: string) => state.order.get(id) ?? -1;
export const depthOf = (id: string) => state.depth.get(id) ?? 0;

/** The list mod's settings: closed, or how they were opened. `count` tells one time from the next. */
export interface Settings { readonly thread: ThreadRef | null; readonly entry?: string; readonly action: false; readonly count: number }
let settings: Settings | null = null, timesOpened = 0;
const settingsListeners = new Set<() => void>();
export const useSettings = () => useSyncExternalStore((listener) => { settingsListeners.add(listener); return () => void settingsListeners.delete(listener); }, () => settings);
export function openSettings(asked: Omit<Settings, "action" | "count"> | null) {
  settings = asked && { ...asked, action: false, count: ++timesOpened };
  for (const listener of settingsListeners) listener();
}

/** Attach point "drop". */
export const drop = <Input extends { readonly activeKey: string }, Result extends Drop>(plan: (input: Input) => Result, input: Input): Result => { const own = plan(input), item = state.items.get(input.activeKey); return state.items.size === 0 ? own : withoutOrder(own, item?.movable, item?.stays); };

export const useList = () => useSyncExternalStore(subscribe, () => state);
const PLAIN = {};
export const useItem = (id: string) => useSyncExternalStore(subscribe, () => state.items.get(id) ?? (PLAIN as Partial<NonNullable<ReturnType<Answer["items"]["get"]>>>));
export const useDepth = (id: string) => useSyncExternalStore(subscribe, () => state.depth.get(id) ?? 0);

let seen: Sections<EnvironmentThreadShell> | null = null;
const watchers = new Set<() => void>();
export const watchThreads = (watch: () => void) => { watchers.add(watch); return () => void watchers.delete(watch); };
export const seenThreads = (): ReadonlyArray<readonly [Section, readonly EnvironmentThreadShell[]]> | null => seen && SECTIONS.map((section) => [section, seen![`${section}Threads`]] as const);

/** Threads we have sorted by T3 Code's own rules without drawing them: nothing of ours happens to those. */
const asides = new WeakSet<object>();
export const aside = <Input extends object>(input: Input): Input => { asides.add(input); return input; };

/** Attach point "list". A mod always gets what T3 Code found, never its own last answer. */
export function list<Input extends object, Result extends Sections<EnvironmentThreadShell>>(partition: (input: Input) => Result, input: Input): Result {
  const own = partition(input);
  if (asides.has(input)) return own;
  seen = own;
  if (watchers.size > 0) queueMicrotask(() => { for (const watch of watchers) watch(); });
  return arrange<EnvironmentThreadShell, Result>(own, state, (threads) => adjacentGroupMembers(threads));
}
/** Attach point "signal". T3 Code's sidebar computes its list again when this set changes, so a new answer changes it. */
export function useSignal(useT3: () => ReadonlySet<string>): ReadonlySet<string> {
  const own = useT3(), items = useSyncExternalStore(subscribe, () => state.items);
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Set(own), [own, items]);
}

// What the user chose in a mod's menus and folds. It stays on this device, for each mod apart: another one gives the same words other meanings.
const VIEW = storageKey("list");
type View = Readonly<Record<string, unknown>>;
let views: Readonly<Record<string, View>> = (() => { try { return JSON.parse(localStorage.getItem(VIEW) ?? "{}") as Record<string, View>; } catch { return {}; } })();
let owner = "", view: View = {};
const viewListeners = new Set<() => void>();
export function showViewOf(mod: string) {
  if (owner === mod) return;
  const known = Object.hasOwn(views, mod) ? views[mod] : undefined;
  owner = mod;
  view = typeof known === "object" && known !== null ? known : {};
  for (const listener of viewListeners) listener();
}
export const useView = () => useSyncExternalStore((listener) => { viewListeners.add(listener); return () => void viewListeners.delete(listener); }, () => view);
export function setView(name: string, value: string | boolean) {
  const { [name]: _old, ...rest } = view;
  view = value === false ? rest : { ...rest, [name]: value };
  views = { ...views, [owner]: view };
  localStorage.setItem(VIEW, JSON.stringify(views));
  for (const listener of viewListeners) listener();
}
export const flipView = (name: string) => setView(name, !view[name]);
