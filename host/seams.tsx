/** What the host puts around each attach point in seams/points.ts. T3: T3 Code's own component. */
import type { ComponentProps, ReactNode } from "react";
import type { AppRoot } from "~/AppRoot";
import type { AppSidebarLayout } from "~/components/AppSidebarLayout";
import type { ChatComposer } from "~/components/chat/ChatComposer";
import type { usePendingUserInputDraft } from "~/components/chat/usePendingThreadRequests";
import type { ComposerBannerStack } from "~/components/chat/ComposerBannerStack";
import type { MarkdownCodeBlock } from "~/components/chat/MarkdownCodeBlock";
import type { ThreadTimeline } from "~/components/chat/ThreadTimeline";
import type { AssistantTimelineRow } from "~/components/chat/TimelineAssistantRows";
import type { WorkingTimelineRow } from "~/components/chat/TimelineWorkGroupRows";
import type { SidebarChromeFooter } from "~/components/sidebar/SidebarChrome";
import type { SettingsSidebarNav } from "~/components/settings/SettingsSidebarNav";
import type { SidebarMenu } from "~/components/ui/sidebar";
import type { SidebarThreadHeader } from "~/components/sidebar/SidebarThreadHeader";
import type { SidebarThreadRow } from "~/components/sidebar/SidebarThreadRow";
import type { SidebarDraftBlock } from "~/components/sidebar/SidebarDraftBlock";
import type { SidebarProjectScopeMenu } from "~/components/sidebar/SidebarProjectScopeMenu";
import type { ThreadHoverCardTrigger } from "~/components/ThreadHoverCard";
import type { VirtualizedComboboxList } from "~/components/VirtualizedComboboxList";
import type { RightPanelSurfaceContent } from "~/components/chat/RightPanelSurfaceContent";
import type { PanelTabCloseButton } from "~/components/ui/panel-tab-close-button";
import { Asks } from "./Asks.tsx";
import { JumpHints } from "./jumps.tsx";
import { Answer, BesideMod, Chat, Working } from "./beside.tsx";
import { Gate, Mounts } from "./full.tsx";
import { FilterButton, FilterList } from "./list/Filter.tsx";
import { DraftBlock, ListControls, ListMod, ModRow, Surface } from "./list/List.tsx";
import { Lines } from "./lines.tsx";
import { Boundary, Card, FooterMenu, InFooter, Page, Services, Top } from "./places.tsx";
import { SettingsNav } from "./Mods.tsx";
import { modOf } from "./tabs.ts";
import { Composer, useAnswer } from "./writing.tsx";
import { Modal, PicturesAlone, SideThread, TabContent, TabFrames, TabIcon } from "./windows.tsx";

const safe = (node: ReactNode) => <Boundary>{node}</Boundary>;

export const root = (T3: typeof AppRoot, props: ComponentProps<typeof AppRoot>) => <><T3 {...props} />{safe(<Services router={props.router} />)}{safe(<JumpHints router={props.router} />)}{safe(<ListMod />)}{safe(<BesideMod />)}</>;

export const layout = (T3: typeof AppSidebarLayout, props: ComponentProps<typeof AppSidebarLayout>) => <Gate><T3 {...props}><Page>{props.children}</Page>{safe(<Mounts />)}{safe(<TabFrames />)}{safe(<Modal />)}{safe(<PicturesAlone />)}</T3></Gate>;

export const entries = (T3: typeof SidebarChromeFooter, props: ComponentProps<typeof SidebarChromeFooter>) => <>{safe(<Asks />)}<InFooter value><T3 {...props} /></InFooter></>;

export const settings = (T3: typeof SettingsSidebarNav, props: ComponentProps<typeof SettingsSidebarNav>) => <Boundary fallback={<T3 {...props} />}><SettingsNav T3={T3} props={props} /></Boundary>;

/** T3 Code's list of buttons. Its row at the bottom of the sidebar is one, and isn't exported itself; the sections of its settings are others. */
export const menu = (T3: typeof SidebarMenu, props: ComponentProps<typeof SidebarMenu>) => <FooterMenu T3={T3} props={props} />;

export const tab = (T3: typeof RightPanelSurfaceContent, props: ComponentProps<typeof RightPanelSurfaceContent>) => {
  const id = modOf(props.surface?.id);
  if (props.surface?.kind === "thread") return <SideThread value={{ environmentId: props.threadRef.environmentId, threadId: props.surface.threadId }}><T3 {...props} /></SideThread>;
  return id === null ? <T3 {...props} /> : safe(<TabContent key={id} id={id} />);
};

/** T3 Code hands the tab's icon in as an element that names the tab. Where it no longer does, our tabs keep T3 Code's icon. */
export const tabicon = (T3: typeof PanelTabCloseButton, props: ComponentProps<typeof PanelTabCloseButton>) => {
  const [icon] = [props.children].flat() as { props?: { surface?: { id?: string } } }[], id = modOf(icon?.props?.surface?.id);
  return id === null ? <T3 {...props} /> : <T3 {...props}><TabIcon id={id} /></T3>;
};

export const card = (T3: typeof MarkdownCodeBlock, props: ComponentProps<typeof MarkdownCodeBlock>) => {
  const own = <T3 {...props} />;
  return props.language === "mod" && !props.isStreaming ? <Boundary fallback={own}><Card code={props.code} own={own} /></Boundary> : own;
};

/** The writing box itself. What a mod may do with it is in writing.tsx. */
export const composer = (T3: typeof ChatComposer, props: ComponentProps<typeof ChatComposer>) => <Boundary fallback={<T3 {...props} />}><Composer T3={T3} props={props} /></Boundary>;

export const useQuestion = (useTheirs: typeof usePendingUserInputDraft, scope: Parameters<typeof usePendingUserInputDraft>[0]) => useAnswer(useTheirs, scope);

/** T3 Code uses the same component away from the writing box, "detached"; ours belong at the box only. */
export const line = (T3: typeof ComposerBannerStack, props: ComponentProps<typeof ComposerBannerStack>) =>
  props.detached ? <T3 {...props} /> : <Boundary fallback={<T3 {...props} />}><Lines T3={T3} props={props} /></Boundary>;

export const controls = (T3: typeof SidebarThreadHeader, props: ComponentProps<typeof SidebarThreadHeader>) => <><T3 {...props} />{safe(<Top header={props} />)}{safe(<ListControls />)}</>;

export const row = (T3: typeof SidebarThreadRow, props: ComponentProps<typeof SidebarThreadRow>) => <Boundary fallback={<T3 {...props} />}><ModRow T3={T3} props={props} /></Boundary>;

export const drafts = (T3: typeof SidebarDraftBlock, props: ComponentProps<typeof SidebarDraftBlock>) => <Boundary fallback={<T3 {...props} />}><DraftBlock T3={T3} props={props} /></Boundary>;

export const chat = (T3: typeof ThreadTimeline, props: ComponentProps<typeof ThreadTimeline>) => <Boundary fallback={<T3 {...props} />}><Chat T3={T3} props={props} /></Boundary>;

export const answer = (T3: typeof AssistantTimelineRow, props: ComponentProps<typeof AssistantTimelineRow>) => <Boundary fallback={<T3 {...props} />}><Answer T3={T3} props={props} /></Boundary>;

export const working = (T3: typeof WorkingTimelineRow, props: ComponentProps<typeof WorkingTimelineRow>) => <Boundary fallback={<T3 {...props} />}><Working T3={T3} props={props} /></Boundary>;

export const surface = (T3: typeof ThreadHoverCardTrigger, props: ComponentProps<typeof ThreadHoverCardTrigger>) => <Surface T3={T3} props={props} />;

export const filter = (T3: typeof SidebarProjectScopeMenu, props: ComponentProps<typeof SidebarProjectScopeMenu>) => <Boundary fallback={<T3 {...props} />}><FilterButton T3={T3} props={props} /></Boundary>;

export const filterlist = (T3: typeof VirtualizedComboboxList, props: ComponentProps<typeof VirtualizedComboboxList>) => <Boundary fallback={<T3 {...props} />}><FilterList T3={T3} props={props} /></Boundary>;
