/** A list plugin's settings: a box beside the sidebar. It covers no part of the list, so the reader sees there what they change. */
import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SidebarHeaderIconButton } from "~/components/sidebar/SidebarThreadHeader";
import { Button } from "~/components/ui/button";
import type { PluginInfo } from "../../shared/protocol.ts";
import { type Fit, Frame } from "../Frame.tsx";

const WIDTH = 440, GAP = 8, HIGH: Fit = { first: 420, least: 40, most: 2000 };

export function SettingsButton({ plugin, file }: { plugin: PluginInfo; file: string }) {
  const [isOpen, setOpen] = useState(false), opener = useRef<HTMLSpanElement>(null);
  const close = () => { setOpen(false); opener.current?.querySelector("button")?.focus(); };
  return (
    <>
      <span ref={opener} className="inline-flex shrink-0">
        <SidebarHeaderIconButton label={`Settings of ${plugin.title}`} data-plugin-settings-button="" aria-expanded={isOpen} className={isOpen ? "bg-accent text-foreground" : undefined} onClick={() => setOpen(!isOpen)}><SlidersHorizontalIcon /></SidebarHeaderIconButton>
      </span>
      {isOpen ? createPortal(<Box plugin={plugin} file={file} beside={opener} onClose={close} />, document.body) : null}
    </>
  );
}

function Box({ plugin, file, beside, onClose }: { plugin: PluginInfo; file: string; beside: { readonly current: HTMLElement | null }; onClose: () => void }) {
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
  useEffect(() => {
    box.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !(event.target instanceof HTMLInputElement)) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={box} role="dialog" aria-label={`Settings of ${plugin.title}`} tabIndex={-1} data-plugin-settings={plugin.id} className="dialog-glass rounded-2xl border text-foreground"
      style={{ position: "fixed", ...place, zIndex: 60, width: `min(${WIDTH}px, calc(100vw - ${2 * GAP}px))`, maxHeight: `calc(100vh - ${place.top + GAP}px)`, display: "flex", flexDirection: "column", outline: 0, overflow: "hidden" }}
    >
      <header className="flex items-center py-2 ps-4 pe-2 text-sm font-semibold">
        <span className="flex-1">{plugin.title}</span>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Close settings of ${plugin.title}`} onClick={onClose}><XIcon /></Button>
      </header>
      <div style={{ overflowY: "auto" }}><Frame plugin={plugin} file={file} fit={HIGH} blend /></div>
    </div>
  );
}
