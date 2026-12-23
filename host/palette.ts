/** T3 Code's colors, sizes and fonts for plugins, as they are on screen: its theme, the contrast and the interface size the reader set. */
import { useMemo, useSyncExternalStore } from "react";
import { useHtmlRenderTheme } from "~/hooks/useHtmlRenderTheme";
import type { Context } from "../shared/protocol.ts";

/** A plugin's name for it, and T3 Code's. Those with "contrast" already hold the reader's contrast. */
export const PALETTE: Readonly<Record<string, string>> = {
  "--background": "--background", "--foreground": "--contrast-foreground", "--muted": "--muted", "--muted-foreground": "--contrast-muted-foreground",
  "--card": "--card", "--card-foreground": "--contrast-card-foreground", "--popover": "--popover", "--popover-foreground": "--contrast-popover-foreground",
  "--secondary": "--secondary", "--secondary-foreground": "--contrast-secondary-foreground", "--border": "--contrast-border", "--input": "--contrast-input", "--ring": "--contrast-ring",
  "--primary": "--primary", "--primary-foreground": "--primary-foreground", "--accent-surface": "--contrast-accent", "--accent-surface-foreground": "--contrast-accent-foreground",
  "--destructive": "--destructive", "--destructive-foreground": "--destructive-foreground", "--destructive-surface": "--error-surface",
  "--warning": "--warning", "--warning-foreground": "--warning-foreground", "--warning-surface": "--warning-surface", "--success": "--success", "--success-foreground": "--success-foreground", "--info": "--info", "--info-foreground": "--info-foreground",
  "--code-background": "--code-background", "--code-foreground": "--code-foreground", "--placeholder": "--contrast-placeholder", "--secondary-label": "--contrast-secondary-label",
  "--icon-muted": "--contrast-icon-muted", "--message-surface": "--message-surface",
  "--scrollbar-thumb": "--app-scrollbar-thumb", "--scrollbar-thumb-hover": "--app-scrollbar-thumb-hover", "--radius": "--radius", "--font-sans": "--font-sans", "--font-mono": "--font-mono",
};

let changes = 0;
const watchers = new Set<() => void>();
let observer: MutationObserver | null = null;
/** Theme, contrast, fonts and size all end up on <html>. */
function watch(changed: () => void) {
  watchers.add(changed);
  observer ??= new MutationObserver(() => { changes += 1; for (const one of watchers) one(); });
  if (watchers.size === 1) observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme-id"] });
  return () => { watchers.delete(changed); if (watchers.size === 0) observer?.disconnect(); };
}

/** The palette where `element` stands, or the page's own. What T3 Code no longer has keeps the value it gives its own HTML pages. */
export function usePalette(): (element: Element | null) => Context["theme"] {
  const theme = useHtmlRenderTheme(), changed = useSyncExternalStore(watch, () => changes);
  return useMemo(() => {
    // Asked for with every drawing, and read only once per change: it makes the browser work out all styles.
    const known = new Map<Element | null, Context["theme"]>();
    return (element: Element | null) => {
      const place = element?.parentElement ?? null, theme = known.get(place) ?? read(place);
      known.set(place, theme);
      return theme;
    };
    function read(place: Element | null): Context["theme"] {
      const root = getComputedStyle(document.documentElement), here = place ? getComputedStyle(place) : root;
      const values = Object.entries(PALETTE).flatMap(([name, theirs]) => { const value = here.getPropertyValue(theirs).trim(); return value ? [[name, value] as const] : []; });
      return { appearance: theme.appearance, variables: { ...theme.variables, ...Object.fromEntries(values), "--font-size": root.fontSize, "--font-smoothing": root.getPropertyValue("-webkit-font-smoothing") || "auto" } };
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, changed]);
}
