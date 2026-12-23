/** The whole contact surface with T3 Code: what is wrapped while building, and nothing else. */
export interface Point {
  readonly key: string;
  /** From T3 Code's root. */
  readonly file: string;
  /** The exported component, hook or function. */
  readonly name: string;
  /** The wrapper, from host/. */
  readonly from: string;
  readonly wrapper: string;
  /** What is lost without it, for the report after a failed update. */
  readonly gives: string;
}
const place = (key: string, file: string, name: string, gives: string): Point => ({ key, file: `apps/web/src/${file}`, name, from: "seams.tsx", wrapper: key, gives });

export const POINTS: readonly Point[] = [
  place("root", "AppRoot.tsx", "AppRoot", "everything: the host starts here"),
  place("layout", "components/AppSidebarLayout.tsx", "AppSidebarLayout", "pages, the window in the middle, and whose tabs are open"),
  place("entries", "components/sidebar/SidebarChrome.tsx", "SidebarChromeFooter", "where the sidebar's bottom is, and plugins that wait to be installed"),
  place("menu", "components/ui/sidebar.tsx", "SidebarMenu", "plugins beside T3 Code's own buttons at the bottom of the sidebar, and among the sections of its settings"),
  place("settings", "components/settings/SettingsSidebarNav.tsx", "SettingsSidebarNav", "the section of T3 Code's settings that switches plugins on and off"),
  place("tab", "components/chat/RightPanelSurfaceContent.tsx", "RightPanelSurfaceContent", "what a plugin's tab in the right panel shows"),
  place("tabicon", "components/ui/panel-tab-close-button.tsx", "PanelTabCloseButton", "a plugin's own icon on its tab"),
  place("card", "components/chat/MarkdownCodeBlock.tsx", "MarkdownCodeBlock", "cards in messages"),
  place("line", "components/chat/ComposerBannerStack.tsx", "ComposerBannerStack", "the line above the writing box"),
  place("composer", "components/chat/ChatComposer.tsx", "ChatComposer", "the writing box as the answer to a plugin's question"),
  { ...place("question", "components/chat/usePendingThreadRequests.ts", "usePendingUserInputDraft", "what stands in the writing box for a plugin's question"), wrapper: "useQuestion" },
  place("chat", "components/chat/ThreadTimeline.tsx", "ThreadTimeline", "the room for a drawing beside the answers, and which answer is the latest"),
  place("answer", "components/chat/TimelineAssistantRows.tsx", "AssistantTimelineRow", "drawings beside the latest answer"),
  place("working", "components/chat/TimelineWorkGroupRows.tsx", "WorkingTimelineRow", "drawings beside an answer that has no word yet"),
  place("controls", "components/sidebar/SidebarThreadHeader.tsx", "SidebarThreadHeader", "the top of the sidebar, and what is wrong with the thread list"),
  place("row", "components/sidebar/SidebarThreadRow.tsx", "SidebarThreadRow", "redrawn threads"),
  place("surface", "components/ThreadHoverCard.tsx", "ThreadHoverCardTrigger", "a plugin's drawing inside T3 Code's own row, with its hover card and buttons"),
  place("filter", "components/sidebar/SidebarProjectScopeMenu.tsx", "SidebarProjectScopeMenu", "the mark on the filter button, and whose menu is open"),
  place("filterlist", "components/VirtualizedComboboxList.tsx", "VirtualizedComboboxList", "the thread list's menus in the filter button"),
  { key: "rowmenu", file: "apps/web/src/localApi.ts", name: "createLocalApi", from: "list/menu.ts", wrapper: "menu", gives: "a plugin's entries in the menu of its rows" },
  { key: "menu", file: "apps/web/src/localApi.ts", name: "createLocalApi", from: "list/menu.ts", wrapper: "menu", gives: "a plugin's entries in the menu of its rows" },
  { key: "actions", file: "apps/web/src/hooks/useThreadActions.ts", name: "useThreadActions", from: "list/actions.ts", wrapper: "useActions", gives: "threads that a plugin's list keeps from being settled, snoozed or archived" },
  { key: "drop", file: "apps/web/src/components/Sidebar.logic.ts", name: "planSidebarThreadDrop", from: "list/state.ts", wrapper: "drop", gives: "dragging while a plugin orders the list" },
  { key: "list", file: "packages/client-runtime/src/state/threadList.ts", name: "partitionThreadList", from: "list/state.ts", wrapper: "list", gives: "order, groups and filters of the thread list" },
  { key: "signal", file: "apps/web/src/state/entities.ts", name: "useDelegatedUnderParent", from: "list/state.ts", wrapper: "useSignal", gives: "changes of the thread list while it is open" },
];
