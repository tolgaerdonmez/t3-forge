/**
 * A mod's panel is a tab in T3 Code's own right panel, beside browser, terminal and files.
 *
 * T3 Code keeps a list of tabs per thread, and ours stay in the thread where they were opened, like its own. They stand in
 * the list of the thread on screen only: which thread has which is kept in hub.ts. What T3 Code saves never holds a tab of
 * ours, so its own page, another version of it, or a page without the mod finds nothing it doesn't know.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useClosedViewStore } from "~/closedViewStore";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { type RightPanelSurface, type ThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import type { OpenPlace, ThreadRef } from "../shared/protocol.ts";
import { getState, update } from "./hub.ts";

type Panel = ThreadRightPanelState;
export interface OpenTab { readonly id: string; readonly title: string }
type Before = Pick<Panel, "isOpen" | "activeSurfaceId" | "maximized">;

// T3 Code's kind of tab with a title of its own. It draws nothing itself for this kind, only the page of the workflows does.
const PREFIX = "workflow-run:mod:";
const surfaceOf = (id: string, title: string): RightPanelSurface => ({ id: `${PREFIX}${id}`, kind: "workflow-run", environmentId: "mod", runId: id, title });
/** The mod a tab belongs to, or null for T3 Code's own. */
export const modOf = (surface: string | null | undefined): string | null => (surface?.startsWith(PREFIX) ? surface.slice(PREFIX.length) : null);
const isOurs = (surface: string | null | undefined) => modOf(surface) !== null;

/** What a thread's panel showed last without us in front. */
const before = new Map<string, Before>();
const shows = ({ isOpen, activeSurfaceId, maximized }: Panel): Before => ({ isOpen, activeSurfaceId, ...(maximized ? { maximized } : {}) });
/** Where our tabs stood in a thread, in case the reader moved them. */
const spots = new Map<string, Map<string, number>>();

/** A thread's panel as it is without us. */
function without(key: string, panel: Panel): Panel {
  const surfaces = panel.surfaces.filter((surface) => !isOurs(surface.id));
  if (surfaces.length === panel.surfaces.length) return panel;
  if (!isOurs(panel.activeSurfaceId)) return { ...panel, surfaces };
  const { maximized: _ours, ...rest } = panel, was = before.get(key);
  const activeSurfaceId = surfaces.some((surface) => surface.id === was?.activeSurfaceId) ? was!.activeSurfaceId : (surfaces.at(-1)?.id ?? null);
  // An open panel without any tab is T3 Code's choice of tabs, and only there if the reader had opened it.
  const isOpen = panel.isOpen && was?.isOpen === true && (surfaces.length > 0 || was.activeSurfaceId === null);
  return { ...rest, surfaces, activeSurfaceId, isOpen, ...(was?.maximized ? { maximized: true as const } : {}) };
}
const isBlank = (panel: Panel) => !panel.isOpen && panel.surfaces.length === 0 && Object.keys(panel).length === 3;
function withoutAll(panels: Record<string, Panel>): Record<string, Panel> {
  return Object.fromEntries(Object.entries(panels).flatMap(([key, panel]) => {
    const next = without(key, panel);
    return next !== panel && isBlank(next) ? [] : [[key, next]];
  }));
}

let current: ScopedThreadRef | null = null;
let open: readonly OpenTab[] = [];
let placed: readonly string[] = [];
/** The change of T3 Code's store is ours. */
let ours = false;

/** Brings T3 Code's list in step with `tabs` and `front`. */
function sync() {
  const store = useRightPanelStore.getState(), { front } = getState();
  const next = withoutAll(store.byThreadKey), key = current && scopedThreadKey(current);
  for (const [thread, panel] of Object.entries(store.byThreadKey))
    for (const [index, surface] of panel.surfaces.entries()) { const id = modOf(surface.id); if (id !== null) spots.set(thread, (spots.get(thread) ?? new Map()).set(id, index)); }
  if (key && open.length > 0) {
    const old = store.byThreadKey[key], panel: Panel = next[key] ?? { isOpen: false, activeSurfaceId: null, surfaces: [] };
    const has = (id: string | null) => open.some((mod) => mod.id === id), held = modOf(old?.activeSurfaceId);
    if (!isOurs(old?.activeSurfaceId)) before.set(key, shows(panel));
    const spot = (id: string) => spots.get(key)?.get(id) ?? Infinity, surfaces = [...panel.surfaces];
    for (const mod of open.toSorted((a, b) => spot(a.id) - spot(b.id))) surfaces.splice(spot(mod.id), 0, surfaceOf(mod.id, mod.title));
    const seen = has(front) ? front : null, active = seen ?? (has(held) ? held : null);
    next[key] = {
      ...panel, surfaces,
      ...(active === null ? {} : { activeSurfaceId: `${PREFIX}${active}`, isOpen: seen !== null || (old?.isOpen ?? false), ...(old?.maximized && held !== null ? { maximized: true as const } : {}) }),
    };
  }
  placed = open.map((mod) => mod.id);
  if (JSON.stringify(next) === JSON.stringify(store.byThreadKey)) return;
  ours = true;
  try {
    useRightPanelStore.setState({ byThreadKey: next });
    // T3 Code brings a tab of its own to the front after a run, unless the reader has just chosen one.
    if (current && front !== null) store.markUserAction(current);
  } finally { ours = false; }
}

/** The reader did something with T3 Code's own means: chose, moved or closed a tab, or closed the panel. */
function follow(next: ReturnType<typeof useRightPanelStore.getState>, last: typeof next) {
  const key = current && scopedThreadKey(current);
  if (ours || key === null || next.byThreadKey[key] === last.byThreadKey[key]) return;
  const panel = next.byThreadKey[key], active = modOf(panel?.activeSurfaceId);
  if (panel && active === null) before.set(key, shows(panel));
  if (placed.length === 0) return;
  const { tabs, front } = getState(), seen = panel?.isOpen ? active : null;
  // T3 Code counts what a reader closes. A thread that is deleted takes its list along without that.
  const closed = next.closeRevisionByThreadKey[key] !== last.closeRevisionByThreadKey[key] ? placed.filter((id) => !panel?.surfaces.some((surface) => surface.id === `${PREFIX}${id}`)) : [];
  placed = placed.filter((id) => !closed.includes(id));
  if (closed.length > 0 || seen !== front) update({ tabs: tabs.filter((id) => !closed.includes(id)), front: seen });
}

let started = false;
/** From now on T3 Code saves its tabs without ours. */
function start() {
  if (started) return;
  started = true;
  const { partialize } = useRightPanelStore.persist.getOptions();
  // T3 Code's storage saves keyed records only now; without its own partialize, save the same state as before.
  type Saved = ReturnType<NonNullable<typeof partialize>>;
  useRightPanelStore.persist.setOptions({ partialize: (state) => { const kept = { ...state, byThreadKey: withoutAll(state.byThreadKey) }; return partialize ? partialize(kept) : (kept as unknown as Saved); } });
  useRightPanelStore.subscribe(follow);
  // T3 Code remembers closed tabs to open them again. It would look for ours among its workflows.
  useClosedViewStore.subscribe(({ entries, remove }) => { for (const entry of entries) if (entry.kind === "panel-tab" && isOurs(entry.surface.id)) remove(entry.id); });
}

/** `ref`: the thread whose panel the window shows, or null where there is none. `tabs`: the open ones whose mod is there. */
export function placeTabs(ref: ScopedThreadRef | null, tabs: readonly OpenTab[]) {
  start();
  const key = ref && scopedThreadKey(ref);
  current = ref;
  if (getState().threadKey !== key) {
    // Its own tabs come with the next call, before anything is painted. Until then the thread that was left gets its panel back.
    open = [];
    const there = key === null ? undefined : getState().byThread[key];
    // On a narrow screen the panel lies over the chat, and whoever opens a thread there wants to see it.
    update({ threadKey: key, tabs: there?.tabs ?? [], front: isNarrow() ? null : (there?.front ?? null) });
  } else open = tabs;
  if (getState().hasPanel !== (ref !== null)) update({ hasPanel: ref !== null });
  sync();
}

const narrow = () => window.matchMedia(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
/** T3 Code lays its right panel over the chat here. */
export const isNarrow = () => narrow().matches;

/** The mod whose tab was seen before this one's: closing one gives the other back. */
const coveredBy = new Map<string, string | null>();

/** Shows a mod in a place, or in the nearest one it has and the window has room for. `from`: the thread whose line the reader pressed, null for the entry; left out, the mod opened itself. `action`: they pressed the button at its right. `entry`: what they pressed in the mod that opens this one. */
export function openMod(id: string, place: OpenPlace, from?: ThreadRef | null, action = false, entry?: string) {
  const places = getState().mods.find((mod) => mod.id === id)?.places, { tabs } = getState();
  if (!places || !(places.panel ?? places.page ?? places.start ?? places.modal)) return;
  if (from !== undefined) { const { openedFrom } = getState(); update({ openedFrom: { ...openedFrom, [id]: { thread: from, action, ...(entry === undefined ? {} : { entry }), count: (openedFrom[id]?.count ?? 0) + 1 } } }); }
  const inTab = place !== "modal" && places.panel !== undefined && !isNarrow() && (place === "panel" || places.page === undefined);
  const hasPage = (places.page ?? places.start ?? places.panel) !== undefined;
  if (inTab && current && getState().front !== id) coveredBy.set(id, getState().front);
  if (inTab && current) update({ page: null, modal: null, tabs: tabs.includes(id) ? tabs : [...tabs, id], front: id });
  // Where there is no right panel, as in an empty window, it is the page.
  else if (place === "modal" || !hasPage) update({ modal: id });
  else update({ page: id, modal: null, opened: getState().opened + 1 });
}
/** Closes what is seen of a mod: its page, or its tab. The mod seen before in the panel comes back. */
export function closeMod(id: string) {
  const { page, tabs } = getState(), left = tabs.filter((one) => one !== id), last = coveredBy.get(id) ?? null;
  if (page === id) update({ page: null });
  else if (tabs.includes(id)) update({ tabs: left, front: getState().front === id ? (last !== null && left.includes(last) ? last : null) : getState().front });
}
/** The entry in the sidebar: opens the mod, or closes what is seen of it. */
export function toggleMod(id: string, place: OpenPlace) {
  const { page, front, hasPanel } = getState();
  if (page === id || (page === null && hasPanel && front === id && place === "panel")) closeMod(id);
  else openMod(id, place, null);
}
