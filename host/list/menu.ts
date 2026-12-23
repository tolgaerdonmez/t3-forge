/** Our entries in the menu T3 Code opens on a row. Imported by T3 Code's own API for menus, so it stays free of components. */
import type { ContextMenuItem, ContextMenuSource, LocalApi } from "@t3tools/contracts";

export interface Entry { readonly label: string; readonly icon?: string; readonly disabled?: boolean; readonly run: () => void }
/** For the one menu that opens during a press on a row, and never for another. */
let asked: readonly Entry[] = [];
export function withEntries(entries: readonly Entry[], open: () => void) {
  asked = entries;
  try { open(); } finally { asked = []; }
}

const PREFIX = "plugin-entry:";
/** Attach point "menu". T3 Code never hears of a choice that is ours; to it, the menu was closed. */
export function menu(create: () => LocalApi): LocalApi {
  const own = create();
  return {
    ...own,
    contextMenu: {
      ...own.contextMenu,
      show: async <T extends string>(items: readonly ContextMenuItem<T>[], position?: { x: number; y: number }, source?: ContextMenuSource, options?: { minWidth: number }): Promise<T | null> => {
        const entries = asked;
        if (entries.length === 0) return own.contextMenu.show(items, position, source, options);
        const ours = entries.map(({ label, icon, disabled }, index): ContextMenuItem<T> => ({ id: `${PREFIX}${index}` as T, label, ...(icon ? { icon } : {}), ...(disabled ? { disabled } : {}), ...(index === 0 ? { separatorBefore: true } : {}) }));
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
