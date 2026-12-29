// What the host needs from T3 Code beyond what its own types already say. It compiles only while T3 Code has it in the same shape.
// "@point" lines name the attach points of seams/points.ts, so a failed update can say where to look.
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { partitionThreadList } from "@t3tools/client-runtime/state/thread-list";
import type { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import type { AppRoot } from "~/AppRoot";
import type { AppSidebarLayout } from "~/components/AppSidebarLayout";
import type { ChatComposer } from "~/components/chat/ChatComposer";
import type { usePendingUserInputDraft } from "~/components/chat/usePendingThreadRequests";
import type { ComposerBannerStack, ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import type { MarkdownCodeBlock } from "~/components/chat/MarkdownCodeBlock";
import type { ThreadTimeline } from "~/components/chat/ThreadTimeline";
import type { AssistantTimelineRow } from "~/components/chat/TimelineAssistantRows";
import type { WorkingTimelineRow } from "~/components/chat/TimelineWorkGroupRows";
import type { ProjectFavicon } from "~/components/ProjectFavicon";
import type { SidebarChromeFooter } from "~/components/sidebar/SidebarChrome";
import type { SidebarThreadHeader } from "~/components/sidebar/SidebarThreadHeader";
import type { SidebarProjectScopeMenu } from "~/components/sidebar/SidebarProjectScopeMenu";
import type { planSidebarThreadDrop } from "~/components/Sidebar.logic";
import type { ThreadHoverCardTrigger } from "~/components/ThreadHoverCard";
import type { VirtualizedComboboxList } from "~/components/VirtualizedComboboxList";
import type { createLocalApi } from "~/localApi";
import type { useThreadActions } from "~/hooks/useThreadActions";
import type { ThreadActionMenuId } from "~/components/threadActionMenu.logic";
import type { RelativeTimeLabel, SidebarProviderStack, SidebarThreadRow } from "~/components/sidebar/SidebarThreadRow";
import type { ExpandedImageDialog } from "~/components/chat/ExpandedImageDialog";
import type { RightPanelSurfaceContent } from "~/components/chat/RightPanelSurfaceContent";
import type { PanelTabCloseButton } from "~/components/ui/panel-tab-close-button";
import type { RightPanelSurface, ThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import type { SidebarMenu, useMobileSidebarSheetMounted, useSidebarMobile } from "~/components/ui/sidebar";
import type { useHtmlRenderTheme } from "~/hooks/useHtmlRenderTheme";
import type { useDelegatedUnderParent, useQuietThreadShell, useTimelineVisibleTurnItems } from "~/state/entities";
import type { SECTIONS } from "./shared/protocol.ts";

/** T gives at least Shape; otherwise the error names what is missing. */
type Gives<T, Shape> = [T] extends [Shape] ? true : { missing: { [K in keyof Shape as K extends keyof T ? (T[K] extends Shape[K] ? never : K) : K]: Shape[K] } };
type Same<T, Known> = [T] extends [Known] ? ([Known] extends [T] ? true : { gone: Exclude<Known, T> }) : { new: Exclude<T, Known> };
const holds = <_Holds extends true>() => {};

// @point root
holds<Gives<ComponentProps<typeof AppRoot>, { router: { navigate: (...args: never[]) => Promise<void> } }>>();

// @point layout
holds<Gives<ComponentProps<typeof AppSidebarLayout>, { children: ReactNode }>>();

// @point tab tabicon
// Our tab is one of T3 Code's kind with a title, and its list is ours to change and to save without us.
export const surface: RightPanelSurface = { id: "workflow-run:mod:x", kind: "workflow-run", environmentId: "", runId: "", title: "" };
holds<Gives<ComponentProps<typeof RightPanelSurfaceContent>, { surface: RightPanelSurface | null; threadRef: ScopedThreadRef }>>();
holds<Gives<{ preview: { images: { src: string; name: string }[]; index: number }; onClose: () => void }, Pick<ComponentProps<typeof ExpandedImageDialog>, "preview" | "onClose">>>();
holds<Gives<ComponentProps<typeof PanelTabCloseButton>, { children: ReactNode }>>();
holds<Gives<ReturnType<typeof useRightPanelStore.getState>, { byThreadKey: Record<string, ThreadRightPanelState>; closeRevisionByThreadKey: Record<string, number>; markUserAction: (ref: ScopedThreadRef) => number }>>();
// A part of a panel's state nobody here knows might have to be given back, too.
holds<Same<keyof ThreadRightPanelState, "isOpen" | "activeSurfaceId" | "surfaces" | "dismissedDeviceSurfaceIds" | "maximized" | "proactiveDiffTurnId" | "proactiveSubagentsKey" | "proactivePullRequestsKey">>();

// @point entries
holds<Gives<ReturnType<typeof useSidebarMobile>, { isMobile: boolean; setOpenMobile: (open: boolean) => void }>>();
holds<Gives<ReturnType<typeof useMobileSidebarSheetMounted>, boolean>>();
export type Footer = ComponentProps<typeof SidebarChromeFooter>;

// @point menu
holds<Gives<ComponentProps<typeof SidebarMenu>, { children?: ReactNode }>>();

// @point controls
// With recent searches in the count, or the top of the sidebar would stand above them.
holds<Gives<ComponentProps<typeof SidebarThreadHeader>, { isSearching: boolean }>>();
// The number until 0.1.17, the results themselves since.
holds<ComponentProps<typeof SidebarThreadHeader> extends { searchResultCount: number } | { searchResultKeys: readonly string[] } ? true : { missing: "searchResultCount or searchResultKeys" }>();

// @point card
holds<Gives<ComponentProps<typeof MarkdownCodeBlock>, { code: string; language: string; isStreaming: boolean }>>();

// @point line
holds<Gives<ComponentProps<typeof ComposerBannerStack>, { items: ReadonlyArray<ComposerBannerStackItem>; detached?: boolean }>>();
export const added: ComposerBannerStackItem = { id: "mod:x", variant: "info", icon: null, title: null, actions: null };

// @point composer
type Box = ComponentProps<typeof ChatComposer>;
holds<Gives<Box, { pendingUserInputs: { requestId: string; createdAt: string; questions: readonly { id: string; header: string; question: string; options: readonly { label: string }[] }[] }[]; activePendingApproval: unknown; pendingApprovals: unknown[]; activeThreadId: string | null; environmentId: string; activePendingIsResponding: boolean; supportsQuestionAttachments: boolean }>>();
holds<Gives<Parameters<Box["onChangeActivePendingUserInputCustomAnswer"]>, [string, string, ...unknown[]]>>();
holds<Gives<Parameters<Box["onSelectActivePendingUserInputOption"]>, [string, string]>>();

// @point question
type Draft = ReturnType<typeof usePendingUserInputDraft>;
holds<Gives<{ questionIndex: number; activeQuestion: NonNullable<Draft["activePendingProgress"]>["activeQuestion"]; activeDraft: { customAnswer: string }; selectedOptionValues: string[]; customAnswer: string; resolvedAnswer: string | null; usingCustomAnswer: boolean; answeredQuestionCount: number; isLastQuestion: boolean; isComplete: boolean; canAdvance: boolean }, Draft["activePendingProgress"]>>();
holds<Gives<{ activePendingDraftAnswers: Record<string, { customAnswer: string }>; activePendingResolvedAnswers: Record<string, string> | null; activePendingQuestionIndex: number }, Pick<Draft, "activePendingDraftAnswers" | "activePendingResolvedAnswers" | "activePendingQuestionIndex">>>();
holds<Gives<Parameters<typeof usePendingUserInputDraft>[0], { activePendingUserInput: { requestId: string; questions: readonly { id: string }[] } | null }>>();

// @point chat
holds<Gives<ComponentProps<typeof ThreadTimeline>, { threadDetailRef: ScopedThreadRef | null; activeThreadKey: string | null }>>();
type Turn = ReturnType<typeof useTimelineVisibleTurnItems>[number];
holds<Gives<Extract<Turn["item"], { type: "assistant_message" }>, { id: string; text: string; runId: string | null }>>();
holds<Gives<NonNullable<ReturnType<typeof useQuietThreadShell>>, EnvironmentThreadShell>>();

// @point answer
// The same item as in the thread, or nobody knows which answer is the latest.
holds<Gives<ComponentProps<typeof AssistantTimelineRow>["row"], { projectedItem?: Turn }>>();

// @point working
holds<Gives<ComponentProps<typeof WorkingTimelineRow>["row"], { kind: "working" }>>();

// @point row
type Row = ComponentProps<typeof SidebarThreadRow>;
holds<Gives<Row, {
  thread: { environmentId: string; id: string; title: string }; isActive: boolean; isRenaming: boolean;
  onThreadClick: (event: MouseEvent, ref: ScopedThreadRef) => void;
  onThreadActivate: (ref: ScopedThreadRef) => void;
  onStartRename: (ref: ScopedThreadRef, title: string) => void;
  onContextMenu: (ref: ScopedThreadRef, position: { x: number; y: number }, source: ContextMenuSource) => void;
  renamingTitle: string; onRenameTitleChange: (title: string) => void; onCommitRename: (ref: ScopedThreadRef, title: string) => void; onCancelRename: () => void;
  environmentLabel: string | null;
}>>();
// What a mod's row borrows from T3 Code.
holds<Gives<Row, Pick<ComponentProps<typeof SidebarProviderStack>, "thread" | "providerEntryByInstanceId">>>();
export const time: ComponentProps<typeof RelativeTimeLabel> = { timestamp: null };
holds<Gives<NonNullable<Row["sortable"]>, { setNodeRef: (node: HTMLElement | null) => void }>>();
export const rowNames: ReadonlyArray<keyof Row> = ["preview", "section", "navigationParent", "revealRef", "variantAction", "dropVerb"];
// A mod's row is T3 Code's own without its lines, and moves as a drag moves it.
export const shape: Pick<Row, "variant" | "layout"> = { variant: "card", layout: { top: [], middle: [], bottom: [], hidden: [], keepLines: [] } };
holds<Gives<NonNullable<Row["sortable"]>, { isDragging: boolean; transform: { x: number; y: number; scaleX: number; scaleY: number } | null }>>();

// The project's logo in a mod's row, with T3 Code's own fallbacks.
holds<Gives<Row, { project: ComponentProps<typeof ProjectFavicon>["project"] | null; projectIconFallbacks?: ComponentProps<typeof ProjectFavicon>["fallbackProjects"] }>>();

// @point surface
holds<Gives<ComponentProps<typeof ThreadHoverCardTrigger>, { card: ReactNode; children?: ReactNode }>>();
export const surfaceNames: ReadonlyArray<keyof ComponentProps<typeof ThreadHoverCardTrigger>> = ["card", "render", "disabled"];

// @point filter filterlist
export type Filter = ComponentProps<typeof SidebarProjectScopeMenu>;
holds<Gives<ComponentProps<typeof VirtualizedComboboxList>, { items: readonly string[] }>>();

// @point menu
holds<Same<Parameters<typeof createLocalApi>["length"], 0>>();
type Show = ReturnType<typeof createLocalApi>["contextMenu"]["show"];
holds<Same<Parameters<Show>["length"], 1 | 2 | 3 | 4>>();
export const entry: Parameters<Show>[0][number] = { id: "", label: "", disabled: true, separatorBefore: true };

// @point actions
type Actions = ReturnType<typeof useThreadActions>;
holds<Same<Parameters<typeof useThreadActions>["length"], 0>>();
holds<Gives<Awaited<ReturnType<Actions["settleThread"]>>, { _tag: "Success" | "Failure" | "Initial" }>>();
// What isn't one of these would take a thread away that a mod keeps.
export const away: ReadonlyArray<ThreadActionMenuId> = ["settle", "snooze", "archive"];
holds<Same<Extract<keyof Actions, `settle${string}` | `snooze${string}` | `archive${string}`>, "settleThread" | "snoozeThread" | "archiveThread">>();

// @point drop
type Plan = ReturnType<typeof planSidebarThreadDrop>;
// A plan nobody here knows might write an order while a mod has its own.
holds<Same<Plan["kind"], "none" | "settle" | "pin" | "reorder-pinned" | "move-active">>();
holds<Same<Parameters<typeof planSidebarThreadDrop>["length"], 1>>();
holds<Gives<Extract<Plan, { kind: "move-active" }>, { unpin: boolean; unsettle: boolean; unsnooze: boolean; assignments: readonly unknown[] }>>();
holds<Gives<Extract<Plan, { kind: "pin" }>, { extraAssignments: readonly unknown[] }>>();

// @point list
// A section nobody here knows would leave its threads out of every mod's sight.
type Lists = Extract<keyof ReturnType<typeof partitionThreadList<EnvironmentThreadShell>>, `${string}Threads`>;
holds<Same<Lists, `${(typeof SECTIONS)[number]}Threads` | "visibleThreads" | "searchableThreads">>();
// host/threads.ts gives each of these a word of the mod API.
holds<Same<ReturnType<typeof resolveThreadListStatus>, "connecting" | "reconnecting" | "offline" | "approval" | "input" | "action" | "request" | "preparing" | "working" | "waiting" | "failed" | "limited" | "ready">>();

// Its name is what mods hear as "harness".
holds<Gives<NonNullable<ReturnType<Row["providerEntryByInstanceId"]["get"]>>, { displayName: string }>>();

// @point signal
holds<Gives<ReturnType<typeof useDelegatedUnderParent>, ReadonlySet<string>>>();

// @point card layout
// Mods write these names in their styles.
holds<Gives<ReturnType<typeof useHtmlRenderTheme>, { appearance: string; variables: Readonly<Record<string, string>> }>>();
