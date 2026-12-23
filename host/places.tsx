/** Where plugins appear in T3 Code, besides the thread list. */
import { Blocks, X } from "lucide-react";
import { Children, Component, type ComponentProps, type ComponentType, createContext, type MouseEvent, type ReactNode, use, useEffect, useRef } from "react";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { type SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "~/components/ui/sidebar";
import { contextMenuSourceOf, openContextMenuFromKeyboard } from "~/contextMenuSource";
import { readLocalApi } from "~/localApi";
import type { AppRouter } from "~/router";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";
import type { PluginInfo } from "../shared/protocol.ts";
import { type Fit, Frame, setRouter } from "./Frame.tsx";
import { followThreads } from "./follow.ts";
import { followHistory } from "./history.ts";
import { ALL, follow, getState, update, useHub, usePlugin } from "./hub.ts";
import { PluginIcon } from "./Icon.tsx";
import { AllPlugins, useAll } from "./Plugins.tsx";
import { openPlugin, togglePlugin } from "./tabs.ts";
import { useLanguage } from "./language.ts";
import { wordsIn } from "./words.ts";

/** A mistake of ours or of a plugin never takes T3 Code with it. */
export class Boundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) { console.error("[plugins] the host failed", error); }
  override render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children; }
}

export function Services({ router }: { router: AppRouter }) {
  useEffect(() => { setRouter(router); const stop = [followHistory(router), follow(), followThreads()]; return () => { for (const one of stop) one(); }; }, [router]);
  return null;
}

const useStatus = (plugin: PluginInfo) => { const { statuses } = useHub(); return plugin.status ?? statuses[plugin.id]; };
const BAR = "var(--workspace-topbar-height, 44px)";

/** `atStart`: at the window's left edge while the sidebar is folded away, where T3 Code puts the button that unfolds it. */
function Bar({ plugin, atStart = false, onClose }: { plugin: Pick<PluginInfo, "title" | "version" | "rights" | "icon" | "error">; atStart?: boolean; onClose: () => void }) {
  return (
    <header className={`px-3 ${atStart ? COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS : ""}`} title={[plugin.error, plugin.rights.length > 0 ? `${plugin.title} ${plugin.version}: ${plugin.rights.join("; ")}` : ""].filter(Boolean).join("\n")} style={{ height: BAR, flexShrink: 0, display: "flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)", fontWeight: 500, borderBottom: "1px solid var(--border)" }}>
      {plugin.error ? <PluginIcon plugin={plugin} /> : null}
      <span style={{ flex: 1 }}>{plugin.title}</span>
      <Button size="icon-sm" variant="ghost" aria-label={wordsIn(useLanguage()).close(plugin.title)} onClick={onClose}><X /></Button>
    </header>
  );
}

/** T3 Code's own page stays mounted under a plugin's page, so nothing in it starts over. */
export function Page({ children }: { children: ReactNode }) {
  const { page } = useHub(), plugin = usePlugin(page), isAll = useAll().length > 0 && page === ALL, title = wordsIn(useLanguage()).all;
  // A plugin without a page of its own shows its panel on a small screen.
  const file = plugin?.places.page ?? plugin?.places.panel;
  return (
    <>
      <div style={{ display: file || isAll ? "none" : "contents" }}>{children}</div>
      {isAll ? (
        <main data-plugins-page="" style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column" }}>
          <Bar plugin={{ title, version: "", rights: [], icon: "" }} atStart onClose={() => update({ page: null })} />
          <AllPlugins />
        </main>
      ) : null}
      {plugin && file ? (
        <main data-plugin-page={plugin.id} style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column" }}>
          <Bar plugin={plugin} atStart onClose={() => update({ page: null })} />
          <Frame plugin={plugin} file={file} />
        </main>
      ) : null}
    </>
  );
}

/** Like T3 Code's own buttons beside it, see SidebarUtilityItem in its SidebarChrome.tsx. */
function Entry({ plugin, isOff = false }: { plugin: PluginInfo; isOff?: boolean }) {
  const { page, front, hasPanel } = useHub(), status = useStatus(plugin), isOpen = page === plugin.id || (page === null && hasPanel && front === plugin.id), words = wordsIn(useLanguage());
  const { panel, page: own, modal } = plugin.places, opens = (panel ?? own ?? modal) !== undefined, count = isOff ? 0 : (status?.count ?? 0), name = count > 0 ? `${plugin.title} (${count})` : plugin.title;
  const menu = async (event: MouseEvent) => {
    event.preventDefault();
    if (!opens || isOff) return;
    const chosen = await readLocalApi()?.contextMenu.show([
      ...(panel ? [{ id: "panel" as const, label: words.inPanel }] : []),
      { id: "modal" as const, label: words.inWindow },
      ...(own ?? panel ? [{ id: "page" as const, label: words.asPage }] : []),
    ], { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
    if (chosen) openPlugin(plugin.id, chosen, null);
  };
  return (
    <SidebarMenuItem className="shrink-0">
      <SharedTooltipTrigger
        render={
          <SidebarMenuButton
            type="button" size="icon" data-plugin-entry={plugin.id} aria-label={plugin.error ? `${name}: ${plugin.error}` : name} aria-pressed={isOpen} isActive={isOpen} disabled={isOff}
            onClick={(event) => { if (opens) togglePlugin(plugin.id, event.metaKey || event.ctrlKey ? "page" : "panel"); else update({ modal: plugin.id }); }}
            onContextMenu={(event) => void menu(event)} onKeyDown={openContextMenuFromKeyboard}
          >
            <PluginIcon plugin={plugin} />
            {count > 0 ? <span aria-hidden data-plugin-count="" className="pointer-events-none absolute top-0.5 right-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 font-medium text-3xs text-primary-foreground leading-none tabular-nums ring-2 ring-sidebar">{count > 99 ? "99+" : count}</span> : null}
          </SidebarMenuButton>
        }
        label={plugin.error ? <>{name}<br />{plugin.error}</> : name}
      />
    </SidebarMenuItem>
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
/** Where all of them are switched on and off. */
function AllEntry({ isOff }: { isOff: boolean }) {
  const { page } = useHub(), isOpen = page === ALL, label = wordsIn(useLanguage()).all;
  return (
    <SidebarMenuItem className="shrink-0">
      <SharedTooltipTrigger
        render={<SidebarMenuButton type="button" size="icon" data-plugins-entry="" aria-label={label} aria-pressed={isOpen} isActive={isOpen} disabled={isOff} onClick={() => update(isOpen ? { page: null } : { page: ALL, modal: null, opened: getState().opened + 1 })}><Blocks /></SidebarMenuButton>}
        label={label}
      />
    </SidebarMenuItem>
  );
}
export function Entries() {
  useMakeRoom();
  const { plugins, off } = useHub(), hasAny = [...plugins, ...(off ?? [])].some(({ key }) => key !== undefined), entries = (all: readonly PluginInfo[]) => all.filter((plugin) => plugin.places.panel ?? plugin.places.page ?? plugin.places.modal ?? plugin.error), shown = entries(plugins);
  if (shown.length === 0 && !hasAny) return null;
  // As one part of the row: with many of them, or in a narrow sidebar, they go on in a second line and T3 Code's own stay where they are.
  return <SidebarMenuItem className="min-w-0"><ul aria-label="Plugins" className="flex min-w-0 flex-wrap items-center gap-1">{shown.map((plugin) => <Entry key={plugin.id} plugin={plugin} />)}{entries(off ?? []).map((plugin) => <Entry key={plugin.id} plugin={plugin} isOff />)}{hasAny ? <AllEntry isOff={off !== null} /> : null}</ul></SidebarMenuItem>;
}

/** Only the row of buttons at the bottom of the sidebar; T3 Code uses the same list elsewhere. */
export const InFooter = createContext(false);
export function FooterMenu({ T3, props }: { T3: ComponentType<ComponentProps<typeof SidebarMenu>>; props: ComponentProps<typeof SidebarMenu> }) {
  const isRow = use(InFooter), [first, ...rest] = Children.toArray(props.children);
  // T3 Code's own buttons are one child; what it says beside them, like an update, comes after and keeps to the right.
  return isRow ? <InFooter value={false}><T3 {...props}>{first}<Boundary><Entries /></Boundary>{rest}</T3></InFooter> : <T3 {...props} />;
}

const TOP: Fit = { first: 40, least: 1, most: 240 };
/** Above the threads, one plugin under the other. It steps aside while T3 Code shows what a search found, or the searches before. */
export function Top({ header }: { header: { readonly isSearching: boolean; readonly searchResultCount?: number; readonly searchResultKeys?: readonly string[] } }) {
  const shown = useHub().plugins.filter((plugin) => plugin.places.top !== undefined);
  if (shown.length === 0) return null;
  // T3 Code 0.1.17 gives the number, later ones the results.
  const found = header.searchResultKeys?.length ?? header.searchResultCount ?? 0;
  // Hidden, not gone: it would start over after every search.
  return (
    <div data-plugin-tops="" style={{ display: header.isSearching || found > 0 ? "none" : "block", paddingTop: 4 }}>
      {shown.map((plugin) => <div key={plugin.id} data-plugin-top={plugin.id}><Frame plugin={plugin} file={plugin.places.top!} fit={TOP} blend /></div>)}
    </div>
  );
}

const CARD: Fit = { first: 120, least: 40, most: 2000 };
/** ```plugin with {"plugin":"<id>","input":…} in a message. Without that plugin it stays T3 Code's own code block. */
export function Card({ code, own }: { code: string; own: ReactNode }) {
  const { plugins } = useHub(), words = wordsIn(useLanguage());
  const named = (() => { try { return JSON.parse(code) as { plugin?: unknown; input?: unknown } | null; } catch { return null; } })();
  const plugin = plugins.find((one) => one.id === named?.plugin);
  const off = plugins.find((one) => one.off?.id === named?.plugin);
  if (!plugin && off) return <p data-plugin-card-off={off.key} className="my-2 text-muted-foreground text-sm">{words.isOff(off.title)}</p>;
  if (!plugin?.places.card) return own;
  return <div data-plugin-card={plugin.id} style={{ margin: "8px 0" }}><Frame plugin={plugin} file={plugin.places.card} input={named?.input ?? null} fit={CARD} /></div>;
}
