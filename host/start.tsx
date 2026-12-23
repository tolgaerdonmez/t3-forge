/** What a phone shows first: a plugin's `start` page, and the button that leads there from every page of T3 Code. */
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { useMobileSidebarSheetMounted, useSidebarMobile } from "~/components/ui/sidebar";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { PluginInfo } from "../shared/protocol.ts";
import { PHONE, useHub } from "./hub.ts";
import { PluginIcon } from "./Icon.tsx";
import { togglePlugin } from "./tabs.ts";

/** A narrow window, or a phone on its side. */
export const useIsPhone = () => useMediaQuery(PHONE);
/** The first one that has such a page. */
export const useStart = (): PluginInfo | undefined => useHub().plugins.find((plugin) => plugin.places.start !== undefined);

/** T3 Code's bars begin after its button for the sidebar. With ours beside it they begin this much later. */
const ROOM = "2.75rem";
const LEFT = "var(--workspace-controls-left) + var(--workspace-titlebar-control-size) + var(--workspace-titlebar-control-gap)";
export const BAR_ROOM = { "--workspace-titlebar-content-left": `calc(${LEFT} + ${ROOM})` };
/** Whether the button is there: where T3 Code's own one stands in the bar, too. */
export function useStartButton(): PluginInfo | undefined {
  const plugin = useStart(), { isMobile } = useSidebarMobile();
  return isMobile && plugin && !plugin.error ? plugin : undefined;
}

export function StartButton() {
  const plugin = useStartButton(), isCovered = useMobileSidebarSheetMounted(), { page, statuses } = useHub();
  if (!plugin || isCovered) return null;
  const isOpen = page === plugin.id, count = (plugin.status ?? statuses[plugin.id])?.count ?? 0;
  return (
    <div className="fixed top-[var(--workspace-controls-top)] z-50 flex h-[var(--workspace-topbar-height)] items-center" style={{ left: `calc(${LEFT})` }}>
      <Button size="icon" variant="ghost" data-plugin-start={plugin.id} aria-pressed={isOpen} aria-label={count > 0 ? `${plugin.title} (${count})` : plugin.title} className="relative size-[var(--workspace-titlebar-control-size)]!" onClick={() => togglePlugin(plugin.id, "page")}>
        <PluginIcon plugin={plugin} />
        {count > 0 ? <span aria-hidden className="pointer-events-none absolute -top-0.5 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-0.5 font-medium text-2xs text-primary-foreground leading-none tabular-nums ring-2 ring-background">{count > 99 ? "99+" : count}</span> : null}
      </Button>
    </div>
  );
}

const PATIENCE_MS = 2500;
/** While the plugins are on their way, the thread that would go away again a moment later isn't shown. Never for long: T3 Code is there without them, too. */
export function useIsStarting(): boolean {
  const { isStarting } = useHub(), [isLate, setIsLate] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setIsLate(true), PATIENCE_MS); return () => clearTimeout(timer); }, []);
  return isStarting && !isLate;
}
