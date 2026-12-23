/** What a phone shows first: a mod's `start` page, and the button that leads there from every page of T3 Code. */
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { useMobileSidebarSheetMounted, useSidebarMobile } from "~/components/ui/sidebar";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { ModInfo } from "../shared/protocol.ts";
import { PHONE, useHub } from "./hub.ts";
import { ModIcon } from "./Icon.tsx";
import { toggleMod } from "./tabs.ts";

/** A narrow window, or a phone on its side. */
export const useIsPhone = () => useMediaQuery(PHONE);
/** The first one that has such a page. */
export const useStart = (): ModInfo | undefined => useHub().mods.find((mod) => mod.places.start !== undefined);

/** T3 Code's bars begin after its button for the sidebar. With ours beside it they begin this much later. */
const ROOM = "2.75rem";
const LEFT = "var(--workspace-controls-left) + var(--workspace-titlebar-control-size) + var(--workspace-titlebar-control-gap)";
export const BAR_ROOM = { "--workspace-titlebar-content-left": `calc(${LEFT} + ${ROOM})` };
/** Whether the button is there: where T3 Code's own one stands in the bar, too. */
export function useStartButton(): ModInfo | undefined {
  const mod = useStart(), { isMobile } = useSidebarMobile();
  return isMobile && mod && !mod.error ? mod : undefined;
}

export function StartButton() {
  const mod = useStartButton(), isCovered = useMobileSidebarSheetMounted(), { page, statuses } = useHub();
  if (!mod || isCovered) return null;
  const isOpen = page === mod.id, count = (mod.status ?? statuses[mod.id])?.count ?? 0;
  return (
    <div className="fixed top-[var(--workspace-controls-top)] z-50 flex h-[var(--workspace-topbar-height)] items-center" style={{ left: `calc(${LEFT})` }}>
      <Button size="icon" variant="ghost" data-mod-start={mod.id} aria-pressed={isOpen} aria-label={count > 0 ? `${mod.title} (${count})` : mod.title} className="relative size-[var(--workspace-titlebar-control-size)]!" onClick={() => toggleMod(mod.id, "page")}>
        <ModIcon mod={mod} />
        {count > 0 ? <span aria-hidden className="pointer-events-none absolute -top-0.5 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-0.5 font-medium text-2xs text-primary-foreground leading-none tabular-nums ring-2 ring-background">{count > 99 ? "99+" : count}</span> : null}
      </Button>
    </div>
  );
}

const PATIENCE_MS = 2500;
/** While the mods are on their way, the thread that would go away again a moment later isn't shown. Never for long: T3 Code is there without them, too. */
export function useIsStarting(): boolean {
  const { isStarting } = useHub(), [isLate, setIsLate] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setIsLate(true), PATIENCE_MS); return () => clearTimeout(timer); }, []);
  return isStarting && !isLate;
}
