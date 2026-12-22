/** A list plugin's settings: a box beside the sidebar. It covers no part of the list, so the reader sees there what they change. */
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PluginInfo } from "../../shared/protocol.ts";
import { type Fit, Frame } from "../Frame.tsx";

const WIDTH = 440, GAP = 8, HIGH: Fit = { first: 420, least: 40, most: 2000 };
const button = { background: "none", border: 0, borderRadius: 6, color: "var(--muted-foreground)", cursor: "pointer", flexShrink: 0, height: 26, width: 26, display: "grid", placeItems: "center" } satisfies CSSProperties;

export function SettingsButton({ plugin, file }: { plugin: PluginInfo; file: string }) {
  const [isOpen, setOpen] = useState(false), opener = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); opener.current?.focus(); };
  return (
    <>
      <button ref={opener} type="button" data-plugin-settings-button="" aria-label={`Settings of ${plugin.title}`} title={`Settings of ${plugin.title}`} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} style={{ ...button, border: "1px solid var(--border)", ...(isOpen ? { background: "var(--accent-surface)", color: "var(--foreground)" } : {}) }}>
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden><path d="M2 4.5h7M13 4.5h1M2 11.5h1M7 11.5h7" /><circle cx="11" cy="4.5" r="1.8" /><circle cx="5" cy="11.5" r="1.8" /></svg>
      </button>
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
      ref={box} role="dialog" aria-label={`Settings of ${plugin.title}`} tabIndex={-1} data-plugin-settings={plugin.id}
      style={{ position: "fixed", ...place, zIndex: 60, width: `min(${WIDTH}px, calc(100vw - ${2 * GAP}px))`, maxHeight: `calc(100vh - ${place.top + GAP}px)`, display: "flex", flexDirection: "column", outline: 0, overflow: "hidden", border: "1px solid var(--border)", borderRadius: 12, background: "var(--background)", color: "var(--foreground)", boxShadow: "0 12px 40px rgb(0 0 0 / .35)" }}
    >
      <header style={{ display: "flex", alignItems: "center", padding: "8px 8px 4px 14px", fontSize: 13, fontWeight: 600 }}>
        <span style={{ flex: 1 }}>{plugin.title}</span>
        <button type="button" style={button} aria-label={`Close settings of ${plugin.title}`} onClick={onClose}>✕</button>
      </header>
      <div style={{ overflowY: "auto" }}><Frame plugin={plugin} file={file} fit={HIGH} /></div>
    </div>
  );
}
