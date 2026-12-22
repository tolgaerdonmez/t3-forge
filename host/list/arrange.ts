/** Puts a list plugin's answer on top of T3 Code's own thread list. Only logic, so it is checked without a browser. */
import { type ListControl, type ListItem, type Section, SECTIONS } from "../../shared/protocol.ts";

export interface Answer {
  readonly items: ReadonlyMap<string, ListItem>;
  readonly order: ReadonlyMap<string, number>;
  readonly depth: ReadonlyMap<string, number>;
  readonly controls: readonly ListControl[];
}
export const NO_ANSWER: Answer = { items: new Map(), order: new Map(), depth: new Map(), controls: [] };

const ITEM_LIMIT = 5000, HTML_LIMIT = 20_000, DEPTH_LIMIT = 4;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Takes an answer apart, so nothing a plugin can say breaks the list. `known`: the threads it was asked about. */
export function readAnswer(value: unknown, known: ReadonlySet<string>): Answer {
  const { items: rawItems, controls: rawControls } = isRecord(value) ? value : { items: undefined, controls: undefined };
  const text = (raw: unknown, limit = HTML_LIMIT) => (typeof raw === "string" && raw.length <= limit ? raw : undefined);
  const given = new Map<string, ListItem>();
  for (const raw of Array.isArray(rawItems) ? rawItems.slice(0, ITEM_LIMIT) : []) {
    if (!isRecord(raw) || typeof raw.id !== "string" || !known.has(raw.id) || given.has(raw.id)) continue;
    given.set(raw.id, {
      id: raw.id, hidden: raw.hidden === true, under: text(raw.under, 500), html: text(raw.html), after: text(raw.after), color: text(raw.color, 100),
      section: SECTIONS.find((section) => section === raw.section),
    });
  }
  const depth = new Map<string, number>(), items = new Map<string, ListItem>();
  /** A thread under itself, under a hidden one or under one nobody knows stands on its own. */
  const measure = (id: string, above: ReadonlySet<string>): number => {
    const done = depth.get(id);
    if (done !== undefined) return done;
    const item = given.get(id), parent = item?.under;
    const nests = parent !== undefined && known.has(parent) && !given.get(parent)?.hidden && !above.has(parent) && parent !== id;
    const own = nests ? Math.min(DEPTH_LIMIT, measure(parent, new Set([...above, id])) + 1) : 0;
    if (item) { depth.set(id, own); items.set(id, nests ? item : { ...item, under: undefined }); }
    return own;
  };
  for (const id of given.keys()) measure(id, new Set());
  const controls = (Array.isArray(rawControls) ? rawControls.slice(0, 4) : []).flatMap((raw): ListControl[] =>
    isRecord(raw) && typeof raw.id === "string" && isRecord(raw.options)
      ? [{ id: raw.id, label: text(raw.label, 60) ?? raw.id, options: Object.fromEntries(Object.entries(raw.options).slice(0, 50).map(([key, label]) => [key, String(label)])) }]
      : [],
  );
  return { items, order: new Map([...given.keys()].map((id, index) => [id, index])), depth, controls };
}

interface Thread { readonly environmentId: string; readonly id: string; readonly group?: unknown }
export type Sections<T> = { readonly [S in Section as `${S}Threads`]: readonly T[] };
export const threadKey = (thread: Pick<Thread, "environmentId" | "id">) => `${thread.environmentId}:${thread.id}`;

const ungrouped = new WeakMap<object, unknown>();
/** The same copy every time, so T3 Code's rows don't draw again for nothing. */
function withoutGroup<T extends Thread>(thread: T): T {
  if (!thread.group) return thread;
  const copy = (ungrouped.get(thread) as T | undefined) ?? { ...thread, group: null };
  ungrouped.set(thread, copy);
  return copy;
}

export function arrange<T extends Thread, L extends Sections<T>>(list: L, answer: Answer, keepGroupsTogether: (threads: readonly T[]) => readonly T[]): L {
  const { items, order } = answer;
  if (items.size === 0) return list;
  const present = new Set(SECTIONS.flatMap((section) => list[`${section}Threads`].map(threadKey)));
  const roots = Object.fromEntries(SECTIONS.map((section) => [section, [] as T[]])) as Record<Section, T[]>;
  const children = new Map<string, T[]>();
  for (const section of SECTIONS)
    for (const thread of list[`${section}Threads`]) {
      const item = items.get(threadKey(thread));
      if (item?.hidden) continue;
      if (item?.under !== undefined && present.has(item.under)) children.set(item.under, [...(children.get(item.under) ?? []), thread]);
      else roots[item?.section ?? section].push(thread);
    }
  // A thread the plugin hasn't seen yet comes first, where T3 Code puts new ones.
  const rank = (thread: T) => order.get(threadKey(thread)) ?? -1;
  const byRank = (a: T, b: T) => rank(a) - rank(b);
  const next: Record<string, readonly T[]> = {};
  for (const section of SECTIONS) {
    const out: T[] = [];
    const put = (thread: T, nested: boolean) => {
      const under = children.get(threadKey(thread));
      // T3 Code's own groups act on all their members at once, so a family never joins one.
      out.push(nested || under ? withoutGroup(thread) : thread);
      for (const child of under?.sort(byRank) ?? []) put(child, true);
    };
    const own = roots[section].sort(byRank).map((thread) => (children.has(threadKey(thread)) ? withoutGroup(thread) : thread));
    for (const thread of keepGroupsTogether(own)) put(thread, false);
    next[`${section}Threads`] = out;
  }
  return { ...list, ...next };
}
