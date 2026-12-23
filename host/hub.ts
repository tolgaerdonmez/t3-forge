/** What the page knows about mods, kept in step with the hub. Without a hub it knows none, and T3 Code is as it was. */
import { useLanguage } from "./language.ts";
import { useMemo, useSyncExternalStore } from "react";
import { CONNECTION_FILE, storageKey } from "../shared/brand.ts";
import type { SharedPlace } from "../shared/manifest.ts";
import { type Connection, type Context, type FullScript, type Picture, type ModInfo, spoken, type Status } from "../shared/protocol.ts";
import { followTopics } from "./topics.ts";

export interface Tabs { readonly tabs: readonly string[]; readonly front: string | null }
/** The mod whose line is unfolded, and above which thread's writing box. By the pointer alone it folds again when that leaves, and one that showed itself after a while. */
export interface Unfolded {
  readonly id: string;
  readonly threadId: string;
  readonly by: "hover" | "show" | "press" | "action";
  /** What it showed itself for. `seconds`: until it folds, null once the reader turned to it. */
  readonly show?: { readonly id: string; readonly seconds: number | null } | undefined;
  /** The button at the line's right was pressed since it is open. `count` tells one press from the next. */
  readonly isStarted: boolean;
  readonly count: number;
}
/** The reader has pressed nothing in it: it gets no keys, and no writing box. */
export const isQuiet = ({ by }: Unfolded) => by === "hover" || by === "show";
interface State {
  readonly mods: readonly ModInfo[];
  /** While the hub gives no answer: what was there before. */
  readonly off: readonly ModInfo[] | null;
  /** The hub has said which mods there are, or there is none. */
  readonly isAnswered: boolean;
  /** The mod that covers the main area, and the one in the window in the middle. */
  readonly page: string | null;
  /** The window has just opened on a phone, and the mod whose page comes first isn't here yet. */
  readonly isStarting: boolean;
  readonly modal: string | null;
  /** Mods with a tab in the right panel of the thread on screen, and the one of them that is seen. tabs.ts brings them there. */
  readonly tabs: readonly string[];
  readonly front: string | null;
  /** The same for each thread, by its key. A tab stays in the thread where it was opened, like T3 Code's own. */
  readonly byThread: Readonly<Record<string, Tabs>>;
  /** The key of the thread on screen, null where there is no right panel. */
  readonly threadKey: string | null;
  /** The window shows a thread, so there is a right panel for them. */
  readonly hasPanel: boolean;
  readonly unfolded: Unfolded | null;
  /** Pictures a mod shows large. `back` gives its page the keys again. */
  readonly pictures: { readonly images: readonly Picture[]; readonly index: number; readonly back: () => void } | null;
  /** From where each mod was opened last. */
  readonly openedFrom: Readonly<Record<string, NonNullable<Context["opened"]>>>;
  /** Counts how often a page was opened, also one that was open already. */
  readonly opened: number;
  /** Counts a mod's edits, so its frames start over. */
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
/** A narrow window, or a phone on its side. */
export const PHONE = "(max-width: 767px), (pointer: coarse) and (max-height: 500px)";
/** Which mod had a page for the start last time, and where this window was when it was seen last. */
const START = storageKey("start"), HERE = storageKey("here"), AWAY_MS = 60_000;
/** Every opening begins with it. Only whoever follows a link to a thread wants that one: it leads elsewhere than where the window was. */
const stay = () => sessionStorage.setItem(HERE, location.pathname);
function howItBegins(): "start" | "link" | "before" {
  if (!window.matchMedia(PHONE).matches) return "before";
  const isThread = /^\/(?!settings\/|draft\/)[^/]+\/[^/]+$/.test(location.pathname), wasHere = sessionStorage.getItem(HERE) === location.pathname;
  stay();
  return isThread && !wasHere ? "link" : "start";
}
const beginning = howItBegins();
let startDue = beginning === "start";
const lastStart = startDue ? localStorage.getItem(START) : null;
/** The mods are here. The first time, and only then, one that has a page for the start shows it. */
function start(mods: readonly ModInfo[]): Partial<State> {
  const mod = showsIn("start", mods);
  if (mod) localStorage.setItem(START, mod.id); else localStorage.removeItem(START);
  if (!startDue) return {};
  startDue = false;
  return { isStarting: false, ...(mod ? { page: mod.id } : {}) };
}
/** A phone may keep the window alive for hours, and nobody sees whether it did: back in it is an opening, too. Who was in a mod's page goes on there. The chat is one step back. */
function comeBack() {
  if (!window.matchMedia(PHONE).matches || state.page !== null || state.modal !== null) return;
  const mod = showsIn("start", state.mods);
  if (mod && !mod.error) update({ page: mod.id });
}
/** The page comes by itself now, so it is no step to go back from. */
let isBeginning = false;
export const beginsNow = () => isBeginning;
/** It takes too long, or nobody is signed in: T3 Code's own page is what there is. */
const goWithout = () => { if (state.isStarting || !state.isAnswered) update({ isStarting: false, isAnswered: true }); };
const MOST_THREADS = 100;
let state: State = { mods: [], off: null, isAnswered: false, // The page saved last may be another window's.
  page: beginning === "link" ? null : (lastStart ?? saved.page), isStarting: lastStart !== null, modal: null, tabs: [], front: null, byThread: saved.byThread, threadKey: null, hasPanel: false, unfolded: null, pictures: null, openedFrom: {}, opened: 0, revision: {}, statuses: {} };

const listeners = new Set<() => void>();
export const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
export const getState = () => state;
const inLanguage = (status: Status, language: string): Status => ({ ...spoken(status, language), ...(status.threads ? { threads: Object.fromEntries(Object.entries(status.threads).map(([id, line]) => [id, spoken(line, language)])) } : {}) });
/** With titles and lines in T3 Code's language. */
export function useHub(): State {
  const known = useSyncExternalStore(subscribe, getState), language = useLanguage();
  return useMemo(() => ({
    ...known,
    off: known.off?.map((mod) => spoken(mod, language)) ?? null,
    mods: known.mods.map((mod) => ({ ...spoken(mod, language), ...(mod.status ? { status: inLanguage(mod.status, language) } : {}) })),
    statuses: Object.fromEntries(Object.entries(known.statuses).map(([id, status]) => [id, inLanguage(status, language)])),
  }), [known, language]);
}
/** The hub never has two of them on. */
export const useListMod = () => useHub().mods.find((mod) => mod.places.list !== undefined);
/** Of all that could show something there, the one that does. */
export const showsIn = (place: SharedPlace, mods: readonly ModInfo[]) => mods.find((mod) => mod.places[place] !== undefined && mod.behind?.[place] === undefined);
export const useMod = (id: string | null) => useHub().mods.find((mod) => mod.id === id) ?? null;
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

/** Mods open in the main window. Whoever presses in a thread's own window has that one in front. */
export function showMain(from: Window) {
  if (from !== window && from.document.hasFocus()) void window.desktopBridge?.revealWindow();
}

let connection: Connection | null = null;
export const projectFolder = () => connection?.project;
/** Stands in for all of them. */
const OFF: ModInfo = { id: "@off", base: "", title: "Mods are off", languages: { tr: { title: "Modlar kapalı" } }, icon: "⚠", version: "", places: {}, uses: [], rights: [], error: "The hub, a program on this computer that hands them to T3 Code, gives no answer. T3 Code and your threads work as always." };
/** Counts how often the hub was reached anew: it may be another one, which knows nothing yet. */
let reached = 0;
export const timesReached = () => reached;
/**
 * Browsers give frames of another site a process of their own. A page on 127.0.0.1 would share its site
 * with the hub, so it asks for the hub under its other name.
 */
const hubAddress = (hub: string) => (location.hostname === "127.0.0.1" ? hub.replace("//127.0.0.1:", "//localhost:") : hub);
export const address = (mod: ModInfo, path: string) => `${connection?.hub ?? ""}${mod.base}/${path}`;

/** False when it didn't arrive. What waits for long is taken back: nobody expects it anymore. */
export async function tellHub(route: string, body: string): Promise<boolean> {
  if (!connection) return false;
  const answer = await fetch(`${connection.hub}${route}`, { method: "POST", headers: { authorization: `Bearer ${connection.key}` }, body, signal: AbortSignal.timeout(6000) }).catch(() => null);
  return answer?.ok === true;
}

const encoder = new TextEncoder();
/** The script of a mod with full access. Another program may answer at the hub's address while it is off, so it has to be signed; in a browser it comes from where this page came. */
export async function scriptOf(id: string): Promise<FullScript & { readonly wraps: readonly string[] }> {
  if (!connection) throw new Error("The hub is off");
  const { hub, key, proof } = connection, answer = await fetch(`${hub}/full?id=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${key}` } });
  if (!answer.ok) throw new Error(await answer.text());
  const script = (await answer.json()) as FullScript & { wraps: string[]; proof: string };
  if (!hub.startsWith("/")) {
    const mine = await crypto.subtle.importKey("raw", encoder.encode(proof ?? ""), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]).catch(() => null);
    const given = Uint8Array.from(atob(script.proof.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
    if (!mine || !proof || !(await crypto.subtle.verify("HMAC", mine, given, encoder.encode(`${id}\0${script.code}`)))) throw new Error("Its script isn't from this computer's hub, so it doesn't run");
  }
  return script;
}

/** A phone changes its network or sleeps for a moment, and what is open in a mod should stay then. */
const PATIENCE_MS = 3000;
/** Asked again after this, when there was no answer or nobody is signed in to T3 Code yet. */
const AGAIN_MS = 3000;

export function follow(): () => void {
  let events: EventSource | undefined, stopped = false, off: number | undefined, again: number | undefined, hiddenAt = 0;
  // A mod's page hears T3 Code's window and the one that opened it, see api/page.js. No other site may be that one.
  window.opener = null;
  const isOff = () => { if (state.off === null) off ??= window.setTimeout(() => { off = undefined; if (state.off === null) { startDue = false; update({ mods: [OFF], off: state.mods, isStarting: false }); } }, PATIENCE_MS); };
  const isOn = () => { clearTimeout(off); off = undefined; };
  const load = async (changed?: string) => {
    if (!connection) return;
    try {
      const response = await fetch(`${connection.hub}/mods`, { headers: { authorization: `Bearer ${connection.key}` } });
      if (!response.ok) throw new Error(await response.text());
      const mods = (await response.json()) as ModInfo[];
      isOn();
      isBeginning = startDue;
      try { update({ mods, off: null, isAnswered: true, ...start(mods), ...(changed === undefined ? {} : { revision: { ...state.revision, [changed]: (state.revision[changed] ?? 0) + 1 } }) }); } finally { isBeginning = false; }
    } catch { isOff(); }
  };
  const later = () => { clearTimeout(again); again = window.setTimeout(() => void connect(), AGAIN_MS); };
  const connect = async () => {
    clearTimeout(again);
    events?.close();
    const response = await fetch(`/${CONNECTION_FILE}`).catch(() => null);
    if (stopped) return;
    if (response?.status === 401) {
      // Signed out, or not signed in yet: what was here belongs to somebody who may see it.
      connection = null; isOn(); goWithout();
      if (state.mods.length > 0 || state.off !== null) update({ mods: [], off: null });
      return later();
    }
    if (!response || response.status >= 500) { if (connection) isOff(); return later(); }
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return goWithout();
    const given = (await response.json()) as Connection;
    if (stopped) return;
    connection = { ...given, hub: hubAddress(given.hub) };
    events = new EventSource(`${connection.hub}/events?key=${encodeURIComponent(connection.key)}`);
    followTopics(events);
    events.onopen = () => { reached++; void load(); };
    // It comes back by itself, except after an answer that says no: another session, or something in between without the hub behind it.
    events.onerror = ({ target }) => { if (target !== events) return; isOff(); if (events?.readyState === EventSource.CLOSED) later(); };
    const id = (event: MessageEvent<string>) => (JSON.parse(event.data) as { id: string }).id;
    events.addEventListener("changed", (event) => void load(id(event)));
    events.addEventListener("status", () => void load());
  };
  // A phone that slept may believe in a connection that is long gone.
  const woke = () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); stay(); return; }
    if (hiddenAt > 0 && Date.now() - hiddenAt > AWAY_MS) comeBack();
    if (connection?.key === "" && hiddenAt > 0 && Date.now() - hiddenAt > PATIENCE_MS) void connect();
    hiddenAt = 0;
  };
  document.addEventListener("visibilitychange", woke);
  window.addEventListener("pagehide", stay);
  void connect();
  return () => { stopped = true; clearTimeout(off); clearTimeout(again); document.removeEventListener("visibilitychange", woke); window.removeEventListener("pagehide", stay); events?.close(); };
}
