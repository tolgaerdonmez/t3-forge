/** Runs the list mod and draws its rows. */
import { cloneElement, type ComponentProps, type ComponentType, createContext, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode, use, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { TriangleAlert } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { resolveThreadProviderStack } from "@t3tools/client-runtime/state/models";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { useLanguage } from "../language.ts";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { sidebarProviderEntriesAtom } from "~/components/Sidebar";
import { JumpHintBadge, RelativeTimeLabel, resolveSidebarThreadStatus, SidebarProviderStack, type SidebarThreadRow, ThreadTopStatusLabel } from "~/components/sidebar/SidebarThreadRow";
import type { ThreadHoverCardTrigger } from "~/components/ThreadHoverCard";
import type { SidebarDraftBlock } from "~/components/sidebar/SidebarDraftBlock";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { cn } from "~/lib/utils";
import { useProjects } from "~/state/entities";
import { useThreadSelectionStore } from "~/threadSelectionStore";
import { useUiStateStore } from "~/uiStateStore";
import { useEnvironmentIdentities } from "~/state/environments";
import type { ModInfo } from "../../shared/protocol.ts";
import { getState, subscribe, update, useHub, useListMod } from "../hub.ts";
import { drawnThreads } from "../threads.ts";
import { ModWorker, useModStyles } from "../Worker.tsx";
import { jumpLabelFor, useJumpOverride } from "../jumps.tsx";
import { wordsIn } from "../words.ts";
import { readAnswer, threadKey } from "./arrange.ts";
import { step, stepOf, useDrag, useGoesAlong, useStep } from "./drag.ts";
import { asksFor, Markup, type Part } from "./Markup.tsx";
import { type Entry, withEntries } from "./menu.ts";
import { SettingsBox } from "./Settings.tsx";
import { connect, flipView, openSettings, pickEntry, setList, setView, showViewOf, takeAnswer, useDepth, useItem, useList, useView, watchThreads } from "./state.ts";

export function ListMod() {
  const { revision } = useHub(), mod = useListMod();
  // A new key per edit: a version that hung stays off until the mod changes.
  return mod ? <Runner key={`${mod.id}:${revision[mod.id] ?? 0}`} mod={mod} /> : null;
}

let isFirst = true;
/** When the page loads, T3 Code scrolls to the open thread before the mod has said where it stands. Once, and never again: later the reader may have scrolled. */
function showOpenRow() {
  if (!isFirst) return;
  isFirst = false;
  // Its own look happens in the next frame, the new order is drawn by the one after it.
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('[data-thread-item] [aria-current="page"]')?.scrollIntoView({ block: "nearest" })));
}
function Runner({ mod }: { mod: ModInfo }) {
  const view = useView(), language = useLanguage(), { id } = mod;
  // Their names are part of what the mod hears, so a new one asks again.
  useProjects(); useEnvironmentIdentities(); useAtomValue(sidebarProviderEntriesAtom);
  useLayoutEffect(() => showViewOf(id), [id]);
  useEffect(() => () => setList(null), []);
  useModStyles(mod, "list", (css) => setList({ css }));
  return (
    <ModWorker
      // Threads change many times a second while agents work.
      mod={mod} place="list" pause={200} watch={watchThreads}
      data={() => ({ threads: drawnThreads(), view, language })}
      connect={connect}
      onAnswer={(value, known, chosen) => {
        takeAnswer(readAnswer(value, known), Number((value as { moves?: unknown } | null)?.moves) || 0);
        // Only what its own menus offer.
        for (const { id: name, options } of readAnswer(value, known).controls) { const next = (chosen as Record<string, unknown> | null | undefined)?.[name]; if (typeof next === "string" && Object.hasOwn(options, next)) setView(name, next); }
        showOpenRow();
      }}
      onFail={(error) => { setList(null); setList({ error: `${id}: ${error}` }); }}
    />
  );
}

/** data-toggle="name" in a mod's markup flips view[name]. */
function toggled(event: MouseEvent): boolean {
  const hit = event.nativeEvent.composedPath().find((node): node is HTMLElement => node instanceof HTMLElement && node.dataset.toggle !== undefined);
  if (!hit) return false;
  event.preventDefault();
  event.stopPropagation();
  flipView(hit.dataset.toggle!);
  return true;
}

export type RowProps = ComponentProps<typeof SidebarThreadRow>;
type TriggerProps = ComponentProps<typeof ThreadHoverCardTrigger>;
const INDENT = 14;
const isColor = (color: string | undefined): color is string => color !== undefined && CSS.supports("color", color);

/** What a mod draws in the row T3 Code is drawing right now. */
interface Drawing { readonly props: RowProps; readonly html: string; readonly indent: number; readonly bar: string | undefined; readonly isMovable: boolean; readonly goesAlong: boolean }
const Drawn = createContext<Drawing | null>(null);
/** T3 Code's row without its lines. What is left is what stands in their corner: a pin, a draft, and the buttons under the mouse. */
const NO_LINES: RowProps["layout"] = { top: [], middle: [], bottom: [], hidden: [], keepLines: [] };

export function ModRow({ T3, props }: { T3: ComponentType<RowProps>; props: RowProps }) {
  const id = threadKey(props.thread), item = useItem(id), depth = useDepth(id), { css } = useList(), by = useStep(id), goesAlong = useGoesAlong(id), words = wordsIn(useLanguage()), jump = useJumpOverride();
  // A mod's page covers T3 Code's chat, so no thread row is the one on screen while it stands there.
  const isPageOpen = useSyncExternalStore(subscribe, () => getState().page !== null);
  const { sortable, onContextMenu } = props, isMovable = item.movable === true && depth === 0, stays = item.stays === true;
  const dropVerb = stays && props.dropVerb === "settle" ? null : props.dropVerb;
  // Where T3 Code itself has a use for the row, like settling it, that is what a release does.
  useDrag(id, isMovable && sortable?.isDragging && dropVerb === null ? (sortable.transform?.y ?? 0) : null, sortable?.isDragging === true);
  const moved = useMemo((): RowProps["sortable"] => {
    if (!sortable || by === null || sortable.isDragging) return sortable;
    return { ...sortable, isDragging: goesAlong, transform: { x: 0, y: by, scaleX: 1, scaleY: 1 }, transition: goesAlong ? "none" : "transform 200ms ease" };
  }, [sortable, by, goesAlong]);
  const { menu } = item;
  const openMenu = useMemo((): RowProps["onContextMenu"] => (ref, position, source) => {
    // Its menu for several threads is about all of them.
    const { hasSelection, selectedThreadKeys } = useThreadSelectionStore.getState(), isOneOfMany = hasSelection() && selectedThreadKeys.has(id);
    const entries: Entry[] = isOneOfMany ? [] : [
      ...(menu ?? []).map(({ id: entry, label, opens }) => ({ label, run: () => { pickEntry(entry, id); if (opens) openSettings({ thread: ref, entry }); } })),
      ...(isMovable ? ([[-1, words.up], [1, words.down]] as const).map(([to, label]) => ({ label, disabled: stepOf(id, to) === null, run: () => step(id, to) })) : []),
    ];
    withEntries(entries, stays && !isOneOfMany, () => onContextMenu(ref, position, source));
  }, [id, menu, isMovable, stays, onContextMenu, words]);
  if (props.preview) return <T3 {...props} />;
  const indent = depth * INDENT, bar = isColor(item.color) ? `inset 2px 0 0 ${item.color}` : undefined;
  // T3 Code's row for the open thread doesn't change the route, so a mod's page over it would stay. A press there gives the chat back.
  const onThreadClick: RowProps["onThreadClick"] = (event, ref) => {
    const nested = event.target instanceof Element && event.target.closest("a, button") !== null;
    if (props.isRouteThread && getState().page !== null && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !nested) update({ page: null });
    props.onThreadClick(event, ref);
  };
  const onThreadActivate: RowProps["onThreadActivate"] = (ref) => {
    if (props.isRouteThread && getState().page !== null) update({ page: null });
    props.onThreadActivate(ref);
  };
  const own = { ...props, jumpLabel: jumpLabelFor(jump, id, props.jumpLabel), isActive: isPageOpen ? false : props.isActive, onThreadClick, onThreadActivate, sortable: moved, onContextMenu: openMenu, dropVerb,
    // T3 Code's own row then has no buttons for it, and keeps its pin and the pen of a draft.
    ...(stays ? { settlementSupported: false, snoozeSupported: false } : {}) };
  if (item.html !== undefined)
    return <Drawn value={{ props: own, html: item.html, indent, bar, isMovable, goesAlong }}><T3 {...own} variant="card" layout={NO_LINES} /></Drawn>;
  return (
    <>
      <T3 {...own} />
      {item.after !== undefined ? <li role="presentation" className="list-none" style={{ marginInlineStart: indent }} onClick={toggled}><Markup html={item.after} css={css} /></li> : null}
      {indent > 0 || bar ? <style>{`li[data-thread-item="${CSS.escape(id)}"]{margin-inline-start:${indent}px;${bar ? `box-shadow:${bar};` : ""}}`}</style> : null}
    </>
  );
}

/** Attach point "surface": what T3 Code's row hands to its hover card, which is all of it. In a mod's row the mod's drawing stands inside; everything else stays T3 Code's. */
export function Surface({ T3, props }: { T3: ComponentType<TriggerProps>; props: TriggerProps }) {
  const drawing = use(Drawn);
  return drawing ? <OwnSurface T3={T3} props={props} drawing={drawing} /> : <T3 {...props} />;
}

/** T3 Code's rename field, in the mod's title: in its letters and exactly as high, so nothing moves. */
function TitleField({ props, style }: { props: RowProps; style?: CSSProperties }) {
  const ref = { environmentId: props.thread.environmentId, threadId: props.thread.id };
  // Enter and Escape take the field away, and the blur that comes with it must not save again.
  const settled = useRef(false);
  return (
    <input
      autoFocus value={props.renamingTitle} dir="auto" aria-label="Thread title" data-mod-title=""
      onChange={(event) => props.onRenameTitleChange(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => { if (!settled.current) props.onCommitRename(ref, props.renamingTitle); }}
      onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        // A key that only ends a composed character, as in Japanese.
        if (event.nativeEvent.isComposing || event.keyCode === 229 || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        settled.current = true;
        if (event.key === "Enter") props.onCommitRename(ref, props.renamingTitle); else props.onCancelRename();
      }}
      style={{ display: "block", boxSizing: "border-box", width: "100%", minWidth: 0, height: "1lh", margin: 0, padding: "0 4px", border: 0, borderRadius: 4, outline: 0, font: "inherit", letterSpacing: "inherit", color: "var(--card-foreground)", background: "var(--card)", boxShadow: "inset 0 0 0 1px var(--foreground)", ...style }}
    />
  );
}
/** As in T3 Code's own rows: a thread that finished and wasn't looked at since has its Done mark in the place of the time. It is one line high, so no row grows. */
function TimeOrDone({ props, at }: { props: RowProps; at: string }) {
  const { thread } = props, local = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey(thread)]);
  const { status, topStatus } = resolveSidebarThreadStatus(thread, resolveThreadLastVisitedAt(thread.lastVisitedAt, local), props.wokeAt, useGT());
  return topStatus?.icon === "done" ? <span className="inline-flex h-[1lh] items-center align-top"><ThreadTopStatusLabel topStatus={topStatus} status={status} thread={thread} /></span> : <RelativeTimeLabel timestamp={at} />;
}
/** What T3 Code draws in the places the mod named. A part it has nothing for keeps what the mod wrote there. */
function partsOf(props: RowProps, html: string, corner: ReactNode): Partial<Record<Part, ReactNode>> {
  const { thread, environmentLabel, providerEntryByInstanceId } = props, harness = providerEntryByInstanceId.get(resolveThreadProviderStack(thread).at(-1)!), at = resolveThreadActivityTimestamp(thread);
  // Buttons for a settled or snoozed thread stand elsewhere in T3 Code's rows. Those have the menu here.
  const hasActions = asksFor(html, "actions") && props.variantAction === "settle" && !props.isRenaming, takesTime = hasActions && props.settlementSupported;
  const named = (label: string, icon: ReactNode) => <SharedTooltipTrigger side="top" label={label} render={<span role="img" aria-label={label} className="inline-flex shrink-0 items-center" />}>{icon}</SharedTooltipTrigger>;
  return {
    ...(props.isRenaming && asksFor(html, "title") ? { title: <TitleField props={props} /> } : {}),
    ...(props.project && asksFor(html, "project") ? { project: <ProjectFavicon project={props.project} fallbackProjects={props.projectIconFallbacks ?? []} className="size-4 shrink-0" /> } : {}),
    ...(harness && asksFor(html, "harness") ? { harness: named(harness.displayName, <SidebarProviderStack thread={thread} providerEntryByInstanceId={providerEntryByInstanceId} />) } : {}),
    ...(environmentLabel !== null && asksFor(html, "device") ? { device: named(environmentLabel, <EnvironmentMachineIcon aria-hidden kind={props.environmentMachine} className="size-3.5 shrink-0 text-icon-muted" />) } : {}),
    // As in T3 Code's rows, the buttons take the place of the time.
    ...(at !== null && asksFor(html, "time") ? { time: <span className={takesTime ? "group-any-hover/sidebar-row:pointer-events-none group-any-hover/sidebar-row:absolute group-any-hover/sidebar-row:opacity-0" : undefined}><TimeOrDone props={props} at={at} /></span> } : {}),
    // Two boxes around them make T3 Code's lines. Here they are as high as the mod's line, so no row grows. Without the word "Settle", as in
    // T3 Code's rows of one line: beside a title it would take half the row, and a press in the middle would meet a button.
    ...(hasActions ? { actions: <span data-mod-actions="" className="inline-flex h-[1lh] items-center align-top [&>div]:contents [&>div>div:first-child]:contents [&_button]:gap-0 [&_button]:text-[0px]">{corner}</span> } : {}),
  };
}

type RowElement = ReactElement<ComponentProps<"div">>;
const isOnToggle = (event: MouseEvent) => event.nativeEvent.composedPath().some((node) => node instanceof HTMLElement && node.dataset.toggle !== undefined);
function OwnSurface({ T3, props: { render, children, ...rest }, drawing: { props, html, indent, bar, isMovable, goesAlong } }: { T3: ComponentType<TriggerProps>; props: TriggerProps; drawing: Drawing }) {
  const id = threadKey(props.thread), { css } = useList(), inside = useRef<HTMLSpanElement>(null), row = render as RowElement, { onClick, onDoubleClick, onKeyDown, className } = row.props;
  useLayoutEffect(() => {
    const line = inside.current!.closest<HTMLElement>("li")!;
    line.dataset.modRow = "";
    // T3 Code guesses the height of a card that is out of sight. A mod's row has another.
    line.style.contentVisibility = "visible";
    return () => { delete line.dataset.modRow; line.style.contentVisibility = ""; };
  }, []);
  useLayoutEffect(() => {
    const line = inside.current!.closest<HTMLElement>("li")!;
    line.style.marginInlineStart = indent > 0 ? `${indent}px` : "";
    line.style.boxShadow = bar ?? "";
    return () => { line.style.marginInlineStart = ""; line.style.boxShadow = ""; };
  }, [indent, bar]);
  return (
    <T3
      {...rest}
      render={cloneElement(row, {
        // T3 Code pales the rows of threads that work or rest. How a mod's row says that is the mod's.
        className: cn(className, "opacity-100", goesAlong && "shadow-none"),
        ...(isMovable ? { "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown" } : {}),
        onClick: (event: MouseEvent<HTMLDivElement>) => { if (!toggled(event)) onClick?.(event); },
        onDoubleClick: (event: MouseEvent<HTMLDivElement>) => { if (!isOnToggle(event)) onDoubleClick?.(event); },
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
          if (isMovable && event.target === event.currentTarget && event.altKey && !event.metaKey && !event.ctrlKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); step(id, event.key === "ArrowUp" ? -1 : 1); }
          else onKeyDown?.(event);
        },
      })}
    >
      <span ref={inside} hidden />
      <Markup html={html} css={css} parts={partsOf(props, html, children)} />
      {/* A mod that draws its own actions gets T3 Code's hint badge there; one without draws it here. */}
      {props.jumpLabel && !asksFor(html, "actions") ? <span data-mod-jump-hint="" style={{ position: "absolute", insetInlineEnd: 8, top: 6, zIndex: 5, pointerEvents: "none" }}><JumpHintBadge label={props.jumpLabel} /></span> : null}
      {/* A mod that names no place for the title gets the field over its row, in the middle. */}
      {props.isRenaming && !asksFor(html, "title") ? <TitleField props={props} style={{ position: "absolute", insetInline: 8, top: "50%", width: "auto", transform: "translateY(-50%)", height: 24, fontSize: 13 }} /> : null}
    </T3>
  );
}

/** Drafts don't show T3 Code's number hints while a mod names where those numbers lead: the mod skips drafts. */
export function DraftBlock({ T3, props }: { T3: ComponentType<ComponentProps<typeof SidebarDraftBlock>>; props: ComponentProps<typeof SidebarDraftBlock> }) {
  const jump = useJumpOverride();
  return jump === null ? <T3 {...props} /> : <T3 {...props} jumpLabelByDraftId={null} />;
}

/** Below the head of the sidebar. The menus themselves are in T3 Code's filter button; here stands what went wrong, and the settings when they are open. */
export function ListControls(): ReactNode {
  const { error } = useList(), mod = useListMod(), words = wordsIn(useLanguage()), settings = mod?.places.settings;
  return (
    <>
      {error !== null ? <div role="status" data-mod-list-error="" title={error} className="flex items-center gap-1.5 px-2 py-1 text-muted-foreground text-xs"><TriangleAlert aria-hidden className="size-3 shrink-0 text-warning" /> {words.failed}</div> : null}
      {mod && settings ? <SettingsBox key={mod.id} mod={mod} file={settings} /> : null}
    </>
  );
}
