/** Where plugins appear in T3 Code, besides the thread list. */
import { useLocation } from "@tanstack/react-router";
import { Component, type ComponentProps, type ComponentType, type CSSProperties, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ComposerBannerStack, ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { useSidebarMobile } from "~/components/ui/sidebar";
import type { AppRouter } from "~/router";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";
import type { PluginInfo } from "../shared/protocol.ts";
import { type Fit, Frame, setRouter } from "./Frame.tsx";
import { followThreads } from "./follow.ts";
import { follow, getState, isNarrow, openPlugin, update, useHub } from "./hub.ts";

/** A mistake of ours or of a plugin never takes T3 Code with it. */
export class Boundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) { console.error("[plugins] the host failed", error); }
  override render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children; }
}

export function Services({ router }: { router: AppRouter }) {
  useEffect(() => { setRouter(router); const stops = [follow(), followThreads()]; return () => { for (const stop of stops) stop(); }; }, [router]);
  return null;
}

const usePlugin = (id: string | null) => useHub().plugins.find((plugin) => plugin.id === id) ?? null;
const useStatus = (plugin: PluginInfo) => { const { statuses } = useHub(); return plugin.status ?? statuses[plugin.id]; };
const BAR = "var(--workspace-topbar-height, 44px)";
const quiet = { background: "none", border: 0, color: "var(--muted-foreground)", cursor: "pointer", font: "inherit", padding: "4px 8px", borderRadius: 6 } satisfies CSSProperties;

/** `atStart`: at the window's left edge while the sidebar is folded away, where T3 Code puts the button that unfolds it. */
function Bar({ plugin, atStart = false, onClose, onGrow }: { plugin: PluginInfo; atStart?: boolean; onClose: () => void; onGrow?: (() => void) | undefined }) {
  return (
    <header className={`px-3 ${atStart ? COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS : ""}`} title={[plugin.error, plugin.rights.length > 0 ? `${plugin.title} ${plugin.version}: ${plugin.rights.join("; ")}` : ""].filter(Boolean).join("\n")} style={{ height: BAR, flexShrink: 0, display: "flex", alignItems: "center", gap: 4, fontSize: 13, fontWeight: 500, borderBottom: "1px solid var(--border)" }}>
      <span style={{ flex: 1 }}>{plugin.error ? "⚠ " : ""}{plugin.title}</span>
      {onGrow ? <button type="button" style={quiet} aria-label={`Open ${plugin.title} as page`} onClick={onGrow}>⤢</button> : null}
      <button type="button" style={quiet} aria-label={`Close ${plugin.title}`} onClick={onClose}>✕</button>
    </header>
  );
}

/** T3 Code's own page stays mounted under a plugin's page, so nothing in it starts over. */
export function Page({ children }: { children: ReactNode }) {
  const plugin = usePlugin(useHub().page), pathname = useLocation({ select: (location) => location.pathname });
  const [shownAt, setShownAt] = useState(pathname);
  if (shownAt !== pathname) {
    setShownAt(pathname);
    if (getState().page !== null) queueMicrotask(() => update({ page: null }));
  }
  // A plugin without a page of its own shows its panel on a small screen.
  const file = plugin?.places.page ?? plugin?.places.panel;
  return (
    <>
      <div style={{ display: file ? "none" : "contents" }}>{children}</div>
      {plugin && file ? (
        <main data-plugin-page={plugin.id} style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column" }}>
          <Bar plugin={plugin} atStart onClose={() => update({ page: null })} />
          <Frame plugin={plugin} file={file} />
        </main>
      ) : null}
    </>
  );
}

const onResize = (listener: () => void) => { window.addEventListener("resize", listener); return () => window.removeEventListener("resize", listener); };
export function Panel() {
  const plugin = usePlugin(useHub().panel), narrow = useSyncExternalStore(onResize, isNarrow), file = plugin?.places.panel;
  if (!plugin || !file || narrow) return null;
  return (
    <aside data-plugin-panel={plugin.id} style={{ width: 380, flexShrink: 0, height: "100%", display: "flex", flexDirection: "column", borderInlineStart: "1px solid var(--border)", background: "var(--background)" }}>
      {/* T3 Code pins its layout buttons to the window's end, in this row. */}
      <div style={{ height: BAR, flexShrink: 0 }} />
      <Bar plugin={plugin} onClose={() => update({ panel: null })} onGrow={plugin.places.page ? () => update({ panel: null, page: plugin.id }) : undefined} />
      <Frame plugin={plugin} file={file} />
    </aside>
  );
}

function Entry({ plugin }: { plugin: PluginInfo }) {
  const { page, panel } = useHub(), status = useStatus(plugin), isOpen = page === plugin.id || panel === plugin.id;
  return (
    <button
      type="button" data-plugin-entry={plugin.id} title={plugin.error} aria-pressed={isOpen}
      style={{ ...quiet, display: "flex", gap: 8, fontSize: 13, textAlign: "start", color: "var(--foreground)", background: isOpen ? "var(--accent)" : "none" }}
      onClick={(event) => openPlugin(plugin.id, event.metaKey || event.ctrlKey ? "page" : "panel")}
    >
      <span aria-hidden>{plugin.error ? "⚠" : plugin.icon}</span>
      <span style={{ flex: 1 }}>{plugin.title}</span>
      {status?.count ? <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--muted-foreground)" }}>{status.count}</span> : null}
    </button>
  );
}
/** On a phone the sidebar covers everything. It goes away when a plugin's page opens, as it does when a thread opens. */
function useMakeRoom() {
  const { opened } = useHub(), { isMobile, setOpenMobile } = useSidebarMobile(), before = useRef(opened);
  useEffect(() => {
    if (isMobile && opened !== before.current) setOpenMobile(false);
    before.current = opened;
  }, [opened, isMobile, setOpenMobile]);
}
export function Entries() {
  useMakeRoom();
  const shown = useHub().plugins.filter((plugin) => plugin.places.panel ?? plugin.places.page ?? plugin.error);
  if (shown.length === 0) return null;
  return <nav aria-label="Plugins" style={{ padding: "4px 8px", display: "flex", flexDirection: "column", gap: 1 }}>{shown.map((plugin) => <Entry key={plugin.id} plugin={plugin} />)}</nav>;
}

const TOP: Fit = { first: 40, least: 1, most: 240 };
/** Above the threads, one plugin under the other. It steps aside while T3 Code shows what a search found, or the searches before. */
export function Top({ header }: { header: { readonly isSearching: boolean; readonly searchResultCount: number } }) {
  const shown = useHub().plugins.filter((plugin) => plugin.places.top !== undefined);
  if (shown.length === 0) return null;
  // Hidden, not gone: it would start over after every search.
  return (
    <div data-plugin-tops="" style={{ display: header.isSearching || header.searchResultCount > 0 ? "none" : "block", paddingTop: 4 }}>
      {shown.map((plugin) => <div key={plugin.id} data-plugin-top={plugin.id}><Frame plugin={plugin} file={plugin.places.top!} fit={TOP} blend /></div>)}
    </div>
  );
}

const CARD: Fit = { first: 120, least: 40, most: 2000 };
/** ```plugin with {"plugin":"<id>","input":…} in a message. Without that plugin it stays T3 Code's own code block. */
export function Card({ code, own }: { code: string; own: ReactNode }) {
  const { plugins } = useHub();
  const named = (() => { try { return JSON.parse(code) as { plugin?: unknown; input?: unknown } | null; } catch { return null; } })();
  const plugin = plugins.find((one) => one.id === named?.plugin);
  if (!plugin?.places.card) return own;
  return <div data-plugin-card={plugin.id} style={{ margin: "8px 0" }}><Frame plugin={plugin} file={plugin.places.card} input={named?.input ?? null} fit={CARD} /></div>;
}

type StripProps = ComponentProps<typeof ComposerBannerStack>;
/** A line above the writing box per plugin that has something to say. T3 Code draws it like its own notices. */
export function Lines({ T3, props }: { T3: ComponentType<StripProps>; props: StripProps }) {
  const { plugins, statuses } = useHub();
  const ours = plugins.flatMap((plugin): ComposerBannerStackItem[] => {
    const status = plugin.status ?? statuses[plugin.id];
    if (!status?.line) return [];
    return [{
      id: `plugin:${plugin.id}`, variant: "info", icon: <span aria-hidden>{plugin.icon}</span>, title: <span data-plugin-line={plugin.id}>{status.line}</span>,
      actions: <button type="button" style={{ ...quiet, color: "var(--foreground)" }} onClick={() => openPlugin(plugin.id, "panel")}>{status.action ?? "Open"}</button>,
    }];
  });
  return ours.length === 0 ? <T3 {...props} /> : <T3 {...props} items={[...props.items, ...ours]} />;
}
