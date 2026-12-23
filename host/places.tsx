/** Where mods appear in T3 Code, besides the thread list. */
import { X } from "lucide-react";
import { Children, Component, type ComponentProps, type ComponentType, createContext, type MouseEvent, type ReactNode, use, useEffect, useRef } from "react";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { type SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "~/components/ui/sidebar";
import { contextMenuSourceOf, openContextMenuFromKeyboard } from "~/contextMenuSource";
import { readLocalApi } from "~/localApi";
import type { AppRouter } from "~/router";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";
import type { ModInfo } from "../shared/protocol.ts";
import { type Fit, Frame, setRouter } from "./Frame.tsx";
import { followThreads } from "./follow.ts";
import { followHistory } from "./history.ts";
import { follow, update, useHub, useMod } from "./hub.ts";
import { ModIcon } from "./Icon.tsx";
import { InSettings, isPreferences, SettingsItem } from "./Mods.tsx";
import { BAR_ROOM, StartButton, useIsPhone, useIsStarting, useStartButton } from "./start.tsx";
import { openMod, toggleMod } from "./tabs.ts";
import { useLanguage } from "./language.ts";
import { wordsIn } from "./words.ts";

/** A mistake of ours or of a mod never takes T3 Code with it. */
export class Boundary extends Component<{ children: ReactNode; fallback?: ReactNode; onFail?: (error: unknown) => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) { if (this.props.onFail) this.props.onFail(error); else console.error("[mods] the host failed", error); }
  override render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children; }
}

export function Services({ router }: { router: AppRouter }) {
  useEffect(() => { setRouter(router); const stop = [followHistory(router), follow(), followThreads()]; return () => { for (const one of stop) one(); }; }, [router]);
  return null;
}

const useStatus = (mod: ModInfo) => { const { statuses } = useHub(); return mod.status ?? statuses[mod.id]; };
const BAR = "var(--workspace-topbar-height, 44px)";

/** `atStart`: at the window's left edge while the sidebar is folded away, where T3 Code puts the button that unfolds it. */
function Bar({ mod, atStart = false, onClose }: { mod: ModInfo; atStart?: boolean; onClose: () => void }) {
  return (
    <header className={`px-3 ${atStart ? COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS : ""}`} title={[mod.error, mod.rights.length > 0 ? `${mod.title} ${mod.version}: ${mod.rights.join("; ")}` : ""].filter(Boolean).join("\n")} style={{ height: BAR, flexShrink: 0, display: "flex", alignItems: "center", gap: 6, fontSize: "var(--text-sm)", fontWeight: 500, borderBottom: "1px solid var(--border)" }}>
      {mod.error ? <ModIcon mod={mod} /> : null}
      <span style={{ flex: 1 }}>{mod.title}</span>
      <Button size="icon-sm" variant="ghost" aria-label={wordsIn(useLanguage()).close(mod.title)} onClick={onClose}><X /></Button>
    </header>
  );
}

/** T3 Code's own page stays mounted under a mod's page, so nothing in it starts over. */
export function Page({ children }: { children: ReactNode }) {
  const mod = useMod(useHub().page), isStarting = useIsStarting(), hasButton = useStartButton() !== undefined;
  // A mod without a page of its own shows its panel on a small screen.
  const file = mod?.places.page ?? mod?.places.start ?? mod?.places.panel;
  return (
    <div style={{ display: "contents", ...(hasButton ? BAR_ROOM : {}) }}>
      <div style={{ display: file || isStarting ? "none" : "contents" }}>{children}</div>
      {mod && file ? (
        <main data-mod-page={mod.id} style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", paddingBottom: "env(safe-area-inset-bottom)", paddingRight: "env(safe-area-inset-right)", paddingLeft: "env(safe-area-inset-left)" }}>
          <Bar mod={mod} atStart onClose={() => update({ page: null })} />
          {/* Another mod gets a frame of its own. The same one, sent elsewhere, would be one more step back. */}
          <Frame key={mod.id} mod={mod} file={file} />
        </main>
      ) : null}
      <Boundary><StartButton /></Boundary>
    </div>
  );
}

/** Like T3 Code's own buttons beside it, see SidebarUtilityItem in its SidebarChrome.tsx. */
function Entry({ mod, isOff = false }: { mod: ModInfo; isOff?: boolean }) {
  const { page, front, hasPanel } = useHub(), status = useStatus(mod), isOpen = page === mod.id || (page === null && hasPanel && front === mod.id), words = wordsIn(useLanguage());
  /** Ours, in words: an icon alone says nothing about all of them. */
  const isNote = mod.id.startsWith("@");
  const { panel, start, page: own = start, modal } = mod.places, opens = (panel ?? own ?? modal) !== undefined, count = isOff ? 0 : (status?.count ?? 0), name = count > 0 ? `${mod.title} (${count})` : mod.title;
  const menu = async (event: MouseEvent) => {
    event.preventDefault();
    if (!opens || isOff) return;
    const chosen = await readLocalApi()?.contextMenu.show([
      ...(panel ? [{ id: "panel" as const, label: words.inPanel }] : []),
      ...(panel ?? mod.places.page ?? modal ? [{ id: "modal" as const, label: words.inWindow }] : []),
      ...(own ?? panel ? [{ id: "page" as const, label: words.asPage }] : []),
    ], { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
    if (chosen) openMod(mod.id, chosen, null);
  };
  return (
    <SidebarMenuItem className="shrink-0">
      <SharedTooltipTrigger
        render={
          <SidebarMenuButton
            type="button" size={isNote ? "default" : "icon"} data-mod-entry={mod.id} aria-label={mod.error ? `${name}: ${mod.error}` : name} aria-pressed={isOpen} isActive={isOpen} disabled={isOff}
            onClick={(event) => { if (opens) toggleMod(mod.id, event.metaKey || event.ctrlKey ? "page" : "panel"); else update({ modal: mod.id }); }}
            onContextMenu={(event) => void menu(event)} onKeyDown={openContextMenuFromKeyboard}
          >
            <ModIcon mod={mod} />
            {isNote ? <span className="whitespace-nowrap">{mod.title}</span> : null}
            {count > 0 ? <span aria-hidden data-mod-count="" className="pointer-events-none absolute top-0.5 right-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 font-medium text-3xs text-primary-foreground leading-none tabular-nums ring-2 ring-sidebar">{count > 99 ? "99+" : count}</span> : null}
          </SidebarMenuButton>
        }
        label={mod.error ? <>{name}<br />{mod.error}</> : name}
        // Long words, and the button that repairs it stands right above.
        {...(mod.error ? { className: "pointer-events-none" } : {})}
      />
    </SidebarMenuItem>
  );
}
/** On a phone the sidebar covers everything. It goes away when a mod's page opens, as it does when a thread opens. */
function useMakeRoom() {
  const { opened } = useHub(), { isMobile, setOpenMobile } = useSidebarMobile(), before = useRef(opened);
  useEffect(() => {
    if (isMobile && opened !== before.current) setOpenMobile(false);
    before.current = opened;
  }, [opened, isMobile, setOpenMobile]);
}
export function Entries() {
  useMakeRoom();
  // One with nothing but a page for the start has its button on a phone only.
  const { mods, off } = useHub(), isPhone = useIsPhone(), entries = (all: readonly ModInfo[]) => all.filter((mod) => mod.places.panel ?? mod.places.page ?? mod.places.modal ?? (isPhone ? mod.places.start : undefined) ?? mod.error), shown = entries(mods);
  if (shown.length === 0) return null;
  // As one part of the row: where they don't all fit beside T3 Code's own, all of them stand in a line below.
  return <SidebarMenuItem className="min-w-0"><ul aria-label="Mods" className="flex min-w-0 flex-wrap items-center gap-1">{shown.map((mod) => <Entry key={mod.id} mod={mod} />)}{entries(off ?? []).map((mod) => <Entry key={mod.id} mod={mod} isOff />)}</ul></SidebarMenuItem>;
}

/** Only the row of buttons at the bottom of the sidebar; T3 Code uses the same list elsewhere. */
export const InFooter = createContext(false);
export function FooterMenu({ T3, props }: { T3: ComponentType<ComponentProps<typeof SidebarMenu>>; props: ComponentProps<typeof SidebarMenu> }) {
  const isRow = use(InFooter), hasAny = useHub().mods.length > 0, [first, ...rest] = Children.toArray(props.children);
  if (use(InSettings) && isPreferences(props.children)) return <T3 {...props}>{props.children}<Boundary><SettingsItem /></Boundary></T3>;
  // T3 Code's own buttons are one child; what it says beside them, like an update, comes after and keeps to the right.
  return isRow ? <InFooter value={false}><T3 {...props} className={`${props.className ?? ""} ${hasAny ? "flex-wrap" : ""}`}>{first}<Boundary><Entries /></Boundary>{rest}</T3></InFooter> : <T3 {...props} />;
}

const TOP: Fit = { first: 40, least: 1, most: 240 };
/** Above the threads, one mod under the other. It steps aside while T3 Code shows what a search found, or the searches before. */
export function Top({ header }: { header: { readonly isSearching: boolean; readonly searchResultCount?: number; readonly searchResultKeys?: readonly string[] } }) {
  const shown = useHub().mods.filter((mod) => mod.places.top !== undefined);
  if (shown.length === 0) return null;
  // T3 Code 0.1.17 gives the number, later ones the results.
  const found = header.searchResultKeys?.length ?? header.searchResultCount ?? 0;
  // Hidden, not gone: it would start over after every search.
  return (
    <div data-mod-tops="" style={{ display: header.isSearching || found > 0 ? "none" : "block", paddingTop: 4 }}>
      {shown.map((mod) => <div key={mod.id} data-mod-top={mod.id}><Frame mod={mod} file={mod.places.top!} fit={TOP} blend /></div>)}
    </div>
  );
}

const CARD: Fit = { first: 120, least: 40, most: 2000 };
/** ```mod with {"mod":"<id>","input":…} in a message. Without that mod it stays T3 Code's own code block. */
export function Card({ code, own }: { code: string; own: ReactNode }) {
  const { mods } = useHub(), words = wordsIn(useLanguage());
  const named = (() => { try { return JSON.parse(code) as { mod?: unknown; input?: unknown } | null; } catch { return null; } })();
  const mod = mods.find((one) => one.id === named?.mod);
  const off = mods.find((one) => one.off?.id === named?.mod);
  if (!mod && off) return <p data-mod-card-off={off.key} className="my-2 text-muted-foreground text-sm">{words.isOff(off.title)}</p>;
  if (!mod?.places.card) return own;
  return <div data-mod-card={mod.id} style={{ margin: "8px 0" }}><Frame mod={mod} file={mod.places.card} input={named?.input ?? null} fit={CARD} /></div>;
}
