/** Our entries in the menu T3 Code opens on a row. Imported by T3 Code's own API for menus, so it stays free of components. */
import type { ContextMenuItem, ContextMenuSource, LocalApi } from "@t3tools/contracts/ipc";

export interface Entry { readonly label: string; readonly disabled?: boolean; readonly run: () => void }
/** For the one menu that opens during a press on a row, and never for another. */
let asked: { readonly entries: readonly Entry[]; readonly stays: boolean } | null = null;
/** `stays`: without T3 Code's entries that would take the thread out of the list. */
export function withEntries(entries: readonly Entry[], stays: boolean, open: () => void) {
  asked = { entries, stays };
  try { open(); } finally { asked = null; }
}
const TAKES_AWAY: readonly string[] = ["settle", "snooze", "archive"];
/** The line above a group stays, also when the group's first entry goes. */
export function withoutAway<Item extends { readonly id: string; readonly separatorBefore?: boolean }>(items: readonly Item[]): Item[] {
  const kept: Item[] = [];
  let isNewGroup = false;
  for (const item of items) {
    isNewGroup ||= item.separatorBefore === true;
    if (TAKES_AWAY.includes(item.id)) continue;
    kept.push(isNewGroup && kept.length > 0 && !item.separatorBefore ? { ...item, separatorBefore: true } : item);
    isNewGroup = false;
  }
  return kept;
}

const PREFIX = "mod-entry:";
/** Attach point "menu". T3 Code never hears of a choice that is ours; to it, the menu was closed. */
export function menu(create: () => LocalApi): LocalApi {
  const own = create();
  return {
    ...own,
    contextMenu: {
      ...own.contextMenu,
      show: async <T extends string>(all: readonly ContextMenuItem<T>[], position?: { x: number; y: number }, source?: ContextMenuSource, options?: { minWidth: number }): Promise<T | null> => {
        const { entries, stays } = asked ?? { entries: [], stays: false }, items = stays ? withoutAway(all) : all;
        if (entries.length === 0) return own.contextMenu.show(items, position, source, options);
        const ours = entries.map(({ label, disabled }, index): ContextMenuItem<T> => ({ id: `${PREFIX}${index}` as T, label, ...(disabled ? { disabled } : {}), ...(index === 0 ? { separatorBefore: true } : {}) }));
        // Before T3 Code's last group: that one deletes, and stays the last.
        const end = items.findLastIndex((item) => item.separatorBefore === true), at = end > 0 ? end : items.length;
        const picked = await own.contextMenu.show([...items.slice(0, at), ...ours, ...items.slice(at)], position, source, options);
        if (!picked?.startsWith(PREFIX)) return picked;
        entries[Number(picked.slice(PREFIX.length))]?.run();
        return null;
      },
    },
  };
}
