/** The list plugin's last answer, and T3 Code's own list it was given. Imported by T3 Code's list code, so it stays free of components. */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { adjacentGroupMembers } from "@t3tools/client-runtime/state/thread-groups";
import { useMemo, useSyncExternalStore } from "react";
import { storageKey } from "../../shared/brand.ts";
import { type Section, SECTIONS } from "../../shared/protocol.ts";
import { type Answer, arrange, NO_ANSWER, type Sections } from "./arrange.ts";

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

/** Attach point "list". A plugin always gets what T3 Code found, never its own last answer. */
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

// What the user chose in the plugin's menus and folds. It stays on this device.
const VIEW = storageKey("list");
type View = Readonly<Record<string, unknown>>;
let view: View = (() => { try { return JSON.parse(localStorage.getItem(VIEW) ?? "{}") as View; } catch { return {}; } })();
const viewListeners = new Set<() => void>();
export const useView = () => useSyncExternalStore((listener) => { viewListeners.add(listener); return () => void viewListeners.delete(listener); }, () => view);
export function setView(name: string, value: string | boolean) {
  const { [name]: _old, ...rest } = view;
  view = value === false ? rest : { ...rest, [name]: value };
  localStorage.setItem(VIEW, JSON.stringify(view));
  for (const listener of viewListeners) listener();
}
export const flipView = (name: string) => setView(name, !view[name]);
