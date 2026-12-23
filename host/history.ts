/**
 * T3 Code's back and forward lead to a plugin's page, too. A page has no address of its own, or T3 Code's own page would
 * meet one it doesn't know. So the entry in T3 Code's history says which page covered the place it leads to.
 */
import type { AppRouter } from "~/router";
import { beginsNow, getState, subscribe, update } from "./hub.ts";

const MARK = "pluginPage";
type Marked = Record<string, unknown> | undefined;
const pageIn = (state: unknown): string | null => { const id = (state as Marked)?.[MARK]; return typeof id === "string" ? id : null; };

export function followHistory({ history }: AppRouter): () => void {
  /** The change is ours, or already in the history. */
  let known = false;
  const quietly = (work: () => void) => { known = true; try { work(); } finally { known = false; } };
  const write = (how: "push" | "replace") => {
    const { href, state } = history.location, { [MARK]: _old, ...rest } = state as unknown as Record<string, unknown>, { page } = getState();
    // It leads to where the reader is, so nothing can be lost that T3 Code would ask about.
    quietly(() => history[how](href, page === null ? rest : { ...rest, [MARK]: page }, { ignoreBlocker: true }));
  };
  let path = history.location.pathname;
  // A page that was open before a reload.
  if (pageIn(history.location.state) !== getState().page) write("replace");
  const stopHistory = history.subscribe(({ location, action }) => {
    // From its empty address T3 Code goes on to a new chat by itself. That is no step of the reader's.
    const moved = location.pathname !== path && !(path === "/" && action.type === "REPLACE"), page = pageIn(location.state);
    path = location.pathname;
    if (known) return;
    const isStep = action.type === "BACK" || action.type === "FORWARD" || action.type === "GO";
    if (isStep || moved) { if (getState().page !== page) quietly(() => update({ page })); }
    // T3 Code changed something about the same place, under the page.
    else if (getState().page !== page) queueMicrotask(() => { if (pageIn(history.location.state) !== getState().page) write("replace"); });
  });
  const stopPages = subscribe(() => { if (!known && pageIn(history.location.state) !== getState().page) write(beginsNow() ? "replace" : "push"); });
  return () => { stopHistory(); stopPages(); };
}
