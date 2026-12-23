/** A list mod's settings: a box beside the sidebar. It covers no part of the list, so the reader sees there what they change. */
import { XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "~/components/ui/button";
import type { ModInfo } from "../../shared/protocol.ts";
import { type Fit, Frame } from "../Frame.tsx";
import { openSettings, type Settings, useSettings } from "./state.ts";

const WIDTH = 440, GAP = 8, HIGH: Fit = { first: 420, least: 40, most: 2000 };

/** Opened from T3 Code's filter button, or from the menu of a row. */
export function SettingsBox({ mod, file }: { mod: ModInfo; file: string }) {
  const opened = useSettings(), anchor = useRef<HTMLSpanElement>(null), before = useRef<Element | null>(null);
  useEffect(() => () => openSettings(null), []);
  const close = () => {
    openSettings(null);
    // Back to the row it came from. A menu that opened it is gone.
    const back = before.current?.closest("[data-sidebar-row]") ?? document.querySelector("[data-mod-filter] button");
    if (back instanceof HTMLElement) back.focus({ preventScroll: true });
  };
  return (
    <>
      <span ref={anchor} aria-hidden className="block h-0 w-full" />
      {opened ? createPortal(<Box mod={mod} file={file} opened={opened} beside={anchor} onOpen={() => { before.current = opened.entry === undefined ? null : document.querySelector(`[data-sidebar-row="${CSS.escape(`${opened.thread?.environmentId}:${opened.thread?.threadId}`)}"]`); }} onClose={close} />, document.body) : null}
    </>
  );
}

function Box({ mod, file, opened, beside, onOpen, onClose }: { mod: ModInfo; file: string; opened: Settings; onOpen: () => void; beside: { readonly current: HTMLElement | null }; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), [place, setPlace] = useState({ left: GAP, top: GAP });
  useLayoutEffect(() => {
    const measure = () => {
      const from = beside.current?.getBoundingClientRect();
      // Beside the sidebar, or as far to the right as the window lets it.
      if (from) setPlace({ left: Math.max(GAP, Math.min(from.right + 2 * GAP, window.innerWidth - WIDTH - GAP)), top: window.innerWidth < from.right + WIDTH ? from.bottom + GAP : from.top });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [beside]);
  useEffect(() => { onOpen(); box.current?.focus();
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [opened.count]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !(event.target instanceof HTMLInputElement)) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={box} role="dialog" aria-label={`Settings of ${mod.title}`} tabIndex={-1} data-mod-settings={mod.id} className="dialog-glass rounded-2xl border text-foreground"
      style={{ position: "fixed", ...place, zIndex: 60, width: `min(${WIDTH}px, calc(100vw - ${2 * GAP}px))`, maxHeight: `calc(100vh - ${place.top + GAP}px)`, display: "flex", flexDirection: "column", outline: 0, overflow: "hidden" }}
    >
      <header className="flex items-center py-2 ps-4 pe-2 text-sm font-semibold">
        <span className="flex-1">{mod.title}</span>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Close settings of ${mod.title}`} onClick={onClose}><XIcon /></Button>
      </header>
      <div style={{ overflowY: "auto" }}><Frame mod={mod} file={file} fit={HIGH} blend opened={opened} onEscape={onClose} /></div>
    </div>
  );
}
