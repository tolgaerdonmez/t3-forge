/** Moving a row that a plugin calls movable: with T3 Code's own drag, with the keys, or from its menu. The rows under it go along. */
import { flushSync } from "react-dom";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { Move } from "../../shared/protocol.ts";
import { type Block, lift, moveTo } from "./arrange.ts";
import { depthOf, hold, itemOf, moveRow } from "./state.ts";

const rowOf = (id: string) => document.querySelector<HTMLElement>(`li[data-thread-item="${CSS.escape(id)}"]`);
/** Of the same section, as they stand in the list; offsets know nothing of what is lifted at the moment. */
function measure(id: string) {
  const own = rowOf(id), list = own?.parentElement, blocks: (Block & { readonly rows: string[] })[] = [];
  if (!own || !list) return { blocks, gap: 0 };
  let last: { id: string; top: number; height: number; rows: string[] } | null = null;
  for (const row of list.querySelectorAll<HTMLElement>(":scope > li[data-thread-item]")) {
    const key = row.dataset.threadItem!;
    if (depthOf(key) === 0) {
      last = itemOf(key)?.movable && row.dataset.sidebarSection === own.dataset.sidebarSection ? { id: key, top: row.offsetTop, height: 0, rows: [] } : null;
      if (last) blocks.push(last);
    }
    if (!last) continue;
    last.rows.push(key);
    last.height = row.offsetTop + row.offsetHeight - last.top;
  }
  return { blocks, gap: Number.parseFloat(getComputedStyle(list).rowGap) || 0 };
}

interface Held { readonly id: string; readonly move: Move | null; /** How far each row stands from its place. */ readonly by: ReadonlyMap<string, number>; readonly along: ReadonlySet<string> }
let held: Held | null = null;
const listeners = new Set<() => void>(), subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
function setHeld(next: Held | null) {
  held = next;
  hold(next !== null);
  for (const listener of listeners) listener();
}
/** Null while nothing is held. */
export const useStep = (id: string): number | null => useSyncExternalStore(subscribe, () => (held ? (held.by.get(id) ?? 0) : null));
export const useGoesAlong = (id: string): boolean => useSyncExternalStore(subscribe, () => held?.along.has(id) === true);

/** The pointer is just being let go, over the list. T3 Code hears the same event later, and ends its drag in it. */
let isLetGo = false;
function letGo(event: PointerEvent) {
  const list = held && rowOf(held.id)?.parentElement?.getBoundingClientRect();
  // Beside the list a thread goes into the writing box.
  isLetGo = !!list && event.clientX >= list.left && event.clientX <= list.right;
  setTimeout(() => { isLetGo = false; });
}
/** `by`: how far T3 Code's drag has carried the row, or null while it carries none, or carries it to a place of its own. `isCarried`: whether it still goes on. */
export function useDrag(id: string, by: number | null, isCarried: boolean) {
  const isHeld = by !== null, goesOn = useRef(isCarried);
  goesOn.current = isCarried;
  useLayoutEffect(() => {
    if (by === null) return;
    const { blocks, gap } = measure(id), { move, aside } = lift(blocks, id, by, gap), steps = new Map<string, number>(), along = new Set<string>();
    for (const block of blocks) for (const row of block.rows) {
      if (block.id === id) { if (row !== id) { steps.set(row, by); along.add(row); } } else { const step = aside.get(block.id); if (step !== undefined) steps.set(row, step); }
    }
    setHeld({ id, move, by: steps, along });
  }, [id, by]);
  useLayoutEffect(() => {
    if (!isHeld) return;
    window.addEventListener("pointerup", letGo, true);
    return () => {
      window.removeEventListener("pointerup", letGo, true);
      // Before the browser draws, so nothing is seen where it was.
      const move = held?.id === id && isLetGo && !goesOn.current ? held.move : null;
      isLetGo = false;
      setHeld(null);
      if (move) moveRow(move);
    };
  }, [id, isHeld]);
}

/** One place up (-1) or down (1), or null at the end. */
export function stepOf(id: string, by: -1 | 1): Move | null {
  const { blocks } = measure(id);
  return moveTo(blocks, id, blocks.findIndex((block) => block.id === id) + by);
}
/** The row keeps the keyboard, and stays in sight. */
export function step(id: string, by: -1 | 1) {
  const move = stepOf(id, by);
  if (!move) return;
  const keep = () => { const row = rowOf(id)?.querySelector<HTMLElement>("[data-sidebar-row]"); row?.focus({ preventScroll: true }); row?.scrollIntoView({ block: "nearest" }); };
  // An element that moves in the page loses the keys. Taken back at once, or the next press would be lost.
  flushSync(() => moveRow(move));
  keep();
  // A menu gives them back only when it has gone.
  requestAnimationFrame(keep);
}
