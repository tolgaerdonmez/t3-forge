/** What the page knows about plugins, kept in step with the hub. Without a hub it knows none, and T3 Code is as it was. */
import { useLanguage } from "./language.ts";
import { useMemo, useSyncExternalStore } from "react";
import { CONNECTION_FILE, storageKey } from "../shared/brand.ts";
import { type Connection, type Context, type Picture, type PluginInfo, spoken, type Status } from "../shared/protocol.ts";
import { followTopics } from "./topics.ts";

export interface Tabs { readonly tabs: readonly string[]; readonly front: string | null }
/** The plugin whose line is unfolded, and above which thread's writing box. By the pointer alone it folds again when that leaves. */
export interface Unfolded {
  readonly id: string;
  readonly threadId: string;
  readonly by: "hover" | "press" | "action";
  /** The button at the line's right was pressed since it is open. `count` tells one press from the next. */
  readonly isStarted: boolean;
  readonly count: number;
}
interface State {
  readonly plugins: readonly PluginInfo[];
  /** While the hub gives no answer: what was there before. */
  readonly off: readonly PluginInfo[] | null;
  /** The plugin that covers the main area, and the one in the window in the middle. */
  readonly page: string | null;
  readonly modal: string | null;
  /** Plugins with a tab in the right panel of the thread on screen, and the one of them that is seen. tabs.ts brings them there. */
  readonly tabs: readonly string[];
  readonly front: string | null;
  /** The same for each thread, by its key. A tab stays in the thread where it was opened, like T3 Code's own. */
  readonly byThread: Readonly<Record<string, Tabs>>;
  /** The key of the thread on screen, null where there is no right panel. */
  readonly threadKey: string | null;
  /** The window shows a thread, so there is a right panel for them. */
  readonly hasPanel: boolean;
  readonly unfolded: Unfolded | null;
  /** Pictures a plugin shows large. `back` gives its page the keys again. */
  readonly pictures: { readonly images: readonly Picture[]; readonly index: number; readonly back: () => void } | null;
  /** From where each plugin was opened last. */
  readonly openedFrom: Readonly<Record<string, NonNullable<Context["opened"]>>>;
  /** Counts how often a page was opened, also one that was open already. */
  readonly opened: number;
  /** Counts a plugin's edits, so its frames start over. */
  readonly revision: Readonly<Record<string, number>>;
  /** States told by a page instead of a server part. */
  readonly statuses: Readonly<Record<string, Status>>;
}

// A key of our own: T3 Code's stored state stays exactly as its own page expects it.
const VIEW = storageKey("view");
const stored = <T>(key: string, fallback: T): T => {
  try { return { ...fallback, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<T>) }; } catch { return fallback; }
};
const saved = stored<Pick<State, "page" | "byThread">>(VIEW, { page: null, byThread: {} });
const MOST_THREADS = 100;
let state: State = { plugins: [], off: null, page: saved.page, modal: null, tabs: [], front: null, byThread: saved.byThread, threadKey: null, hasPanel: false, unfolded: null, pictures: null, openedFrom: {}, opened: 0, revision: {}, statuses: {} };

const listeners = new Set<() => void>();
export const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
export const getState = () => state;
const inLanguage = (status: Status, language: string): Status => ({ ...spoken(status, language), ...(status.threads ? { threads: Object.fromEntries(Object.entries(status.threads).map(([id, line]) => [id, spoken(line, language)])) } : {}) });
/** With titles and lines in T3 Code's language. */
export function useHub(): State {
  const known = useSyncExternalStore(subscribe, getState), language = useLanguage();
  return useMemo(() => ({
    ...known,
    off: known.off?.map((plugin) => spoken(plugin, language)) ?? null,
    plugins: known.plugins.map((plugin) => ({ ...spoken(plugin, language), ...(plugin.status ? { status: inLanguage(plugin.status, language) } : {}) })),
    statuses: Object.fromEntries(Object.entries(known.statuses).map(([id, status]) => [id, inLanguage(status, language)])),
  }), [known, language]);
}
/** The hub never has two of them on. */
export const useListPlugin = () => useHub().plugins.find((plugin) => plugin.places.list !== undefined);
/** Of all that would draw beside answers, the one that does. */
export const besideOf = (plugins: readonly PluginInfo[]) => plugins.find((plugin) => plugin.places.beside !== undefined && plugin.behind === undefined);
export const usePlugin = (id: string | null) => useHub().plugins.find((plugin) => plugin.id === id) ?? null;
export function update(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (state.threadKey !== null && !("threadKey" in patch) && ("tabs" in patch || "front" in patch)) {
    const { [state.threadKey]: _before, ...others } = state.byThread, { tabs, front } = state;
    // The one used last comes last, and the oldest are forgotten.
    state = { ...state, byThread: Object.fromEntries([...Object.entries(others), ...(tabs.length > 0 ? [[state.threadKey, { tabs, front }] as const] : [])].slice(-MOST_THREADS)) };
  }
  if ("page" in patch || "tabs" in patch || "front" in patch) localStorage.setItem(VIEW, JSON.stringify({ page: state.page, byThread: state.byThread }));
  for (const listener of listeners) listener();
}

/** Plugins open in the main window. Whoever presses in a thread's own window has that one in front. */
export function showMain(from: Window) {
  if (from !== window && from.document.hasFocus()) void window.desktopBridge?.revealWindow();
}

let connection: Connection | null = null;
export const projectFolder = () => connection?.project;
/** Stands in for all of them. */
const OFF: PluginInfo = { id: "@off", base: "", title: "Plugins are off", languages: { tr: { title: "Plugin'ler kapalı" } }, icon: "⚠", version: "", places: {}, uses: [], rights: [], error: "The hub, a program on this computer that hands them to T3 Code, gives no answer. T3 Code and your threads work as always." };
/** Counts how often the hub was reached anew: it may be another one, which knows nothing yet. */
let reached = 0;
export const timesReached = () => reached;
/**
 * Browsers give frames of another site a process of their own. A page on 127.0.0.1 would share its site
 * with the hub, so it asks for the hub under its other name.
 */
const hubAddress = (hub: string) => (location.hostname === "127.0.0.1" ? hub.replace("//127.0.0.1:", "//localhost:") : hub);
export const address = (plugin: PluginInfo, path: string) => `${connection?.hub ?? ""}${plugin.base}/${path}`;

/** False when it didn't arrive. What waits for long is taken back: nobody expects it anymore. */
export async function tellHub(route: string, body: string): Promise<boolean> {
  if (!connection) return false;
  const answer = await fetch(`${connection.hub}${route}`, { method: "POST", headers: { authorization: `Bearer ${connection.key}` }, body, signal: AbortSignal.timeout(6000) }).catch(() => null);
  return answer?.ok === true;
}

export function follow(): () => void {
  let events: EventSource | undefined;
  let stopped = false;
  // A plugin's page hears T3 Code's window and the one that opened it, see api/page.js. No other site may be that one.
  window.opener = null;
  const isOff = () => { if (state.off === null) update({ plugins: [OFF], off: state.plugins }); };
  const load = async (changed?: string) => {
    if (!connection) return;
    try {
      const response = await fetch(`${connection.hub}/plugins`, { headers: { authorization: `Bearer ${connection.key}` } });
      if (!response.ok) throw new Error(await response.text());
      const plugins = (await response.json()) as PluginInfo[];
      update({ plugins, off: null, ...(changed === undefined ? {} : { revision: { ...state.revision, [changed]: (state.revision[changed] ?? 0) + 1 } }) });
    } catch { isOff(); }
  };
  void (async () => {
    const response = await fetch(`/${CONNECTION_FILE}`).catch(() => null);
    if (!response?.ok || !response.headers.get("content-type")?.includes("json")) return;
    const given = (await response.json()) as Connection;
    if (stopped) return;
    connection = { ...given, hub: hubAddress(given.hub) };
    events = new EventSource(`${connection.hub}/events?key=${encodeURIComponent(connection.key)}`);
    followTopics(events);
    events.onopen = () => { reached++; void load(); };
    events.onerror = isOff;
    const id = (event: MessageEvent<string>) => (JSON.parse(event.data) as { id: string }).id;
    events.addEventListener("changed", (event) => void load(id(event)));
    events.addEventListener("status", () => void load());
  })();
  return () => { stopped = true; events?.close(); };
}
