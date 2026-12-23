/** What the host puts around each attach point in seams/points.ts. T3: T3 Code's own component. */
import type { ComponentProps, ReactNode } from "react";
import type { AppRoot } from "~/AppRoot";
import type { AppSidebarLayout } from "~/components/AppSidebarLayout";
import type { ComposerBannerStack } from "~/components/chat/ComposerBannerStack";
import type { MarkdownCodeBlock } from "~/components/chat/MarkdownCodeBlock";
import type { ThreadTimeline } from "~/components/chat/ThreadTimeline";
import type { AssistantTimelineRow } from "~/components/chat/TimelineAssistantRows";
import type { WorkingTimelineRow } from "~/components/chat/TimelineWorkGroupRows";
import type { SidebarChromeFooter } from "~/components/sidebar/SidebarChrome";
import type { SidebarThreadHeader } from "~/components/sidebar/SidebarThreadHeader";
import type { SidebarThreadRow } from "~/components/sidebar/SidebarThreadRow";
import { Answer, BesidePlugins, Chat, Working } from "./beside.tsx";
import { ListControls, ListPlugin, PluginRow } from "./list/List.tsx";
import { Boundary, Card, Entries, Lines, Page, Panel, Services, Top } from "./places.tsx";

const safe = (node: ReactNode) => <Boundary>{node}</Boundary>;

export const root = (T3: typeof AppRoot, props: ComponentProps<typeof AppRoot>) => <><T3 {...props} />{safe(<Services router={props.router} />)}{safe(<ListPlugin />)}{safe(<BesidePlugins />)}</>;

export const layout = (T3: typeof AppSidebarLayout, props: ComponentProps<typeof AppSidebarLayout>) => <T3 {...props}><Page>{props.children}</Page>{safe(<Panel />)}</T3>;

export const entries = (T3: typeof SidebarChromeFooter, props: ComponentProps<typeof SidebarChromeFooter>) => <>{safe(<Entries />)}<T3 {...props} /></>;

export const card = (T3: typeof MarkdownCodeBlock, props: ComponentProps<typeof MarkdownCodeBlock>) => {
  const own = <T3 {...props} />;
  return props.language === "plugin" && !props.isStreaming ? <Boundary fallback={own}><Card code={props.code} own={own} /></Boundary> : own;
};

/** T3 Code uses the same component away from the writing box, "detached"; ours belong at the box only. */
export const line = (T3: typeof ComposerBannerStack, props: ComponentProps<typeof ComposerBannerStack>) =>
  props.detached ? <T3 {...props} /> : <Boundary fallback={<T3 {...props} />}><Lines T3={T3} props={props} /></Boundary>;

export const controls = (T3: typeof SidebarThreadHeader, props: ComponentProps<typeof SidebarThreadHeader>) => <><T3 {...props} />{safe(<Top header={props} />)}{safe(<ListControls />)}</>;

export const row = (T3: typeof SidebarThreadRow, props: ComponentProps<typeof SidebarThreadRow>) => <Boundary fallback={<T3 {...props} />}><PluginRow T3={T3} props={props} /></Boundary>;

export const chat = (T3: typeof ThreadTimeline, props: ComponentProps<typeof ThreadTimeline>) => <Boundary fallback={<T3 {...props} />}><Chat T3={T3} props={props} /></Boundary>;

export const answer = (T3: typeof AssistantTimelineRow, props: ComponentProps<typeof AssistantTimelineRow>) => <Boundary fallback={<T3 {...props} />}><Answer T3={T3} props={props} /></Boundary>;

export const working = (T3: typeof WorkingTimelineRow, props: ComponentProps<typeof WorkingTimelineRow>) => <Boundary fallback={<T3 {...props} />}><Working T3={T3} props={props} /></Boundary>;
