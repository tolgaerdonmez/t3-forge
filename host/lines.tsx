/** A line above the writing box per mod that has something to say, and what unfolds from it over the chat. */
import { ChevronDown, ChevronUp } from "lucide-react";
import { type ComponentProps, type ComponentType, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ComposerBannerStack, ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { focusPage, Frame } from "./Frame.tsx";
import { getState, isQuiet, showMain, type Unfolded, update, useHub } from "./hub.ts";
import type { ModInfo, Status, ThreadRef } from "../shared/protocol.ts";
import { Icon } from "./Icon.tsx";
import { useLanguage } from "./language.ts";
import { openMod } from "./tabs.ts";
import { useWritingThread } from "./windows.tsx";
import { wordsIn } from "./words.ts";
import { Asking, meant, useCount } from "./writing.tsx";

type Props = ComponentProps<typeof ComposerBannerStack>;
type By = Unfolded["by"];

/** The pointer rests this long before a line unfolds, so passing over it does nothing, and may be away this long before it folds. */
const REST_MS = 200, AWAY_MS = 300, TYPING_MS = 1000;
/** If a page never says how high it is. */
const SILENT_MS = 600, SLIDE_MS = 180, SETTLE_MS = 500;

/** The whole line is the button; T3 Code's own buttons on it stay above. Unfolded, both are one surface. */
const LINE = "[data-slot=composer-banner]:has([data-mod-line])", OPEN = "[data-slot=composer-banner]:has([data-mod-unfolded])";
const STYLE = `
[data-mod-line] { cursor: pointer; outline: none; }
[data-mod-line]::after { content: ""; position: absolute; inset: 0 0 var(--chat-composer-attachment-overlap, 0px); border-radius: 1rem 1rem 0 0; }
[data-mod-line][aria-expanded=false]:hover::after, [data-mod-line]:not([aria-expanded]):hover::after { background: color-mix(in srgb, var(--foreground) 4%, transparent); }
[data-mod-line]:focus-visible::after { outline: 2px solid var(--ring); outline-offset: -2px; }
${LINE} [data-slot=button] { position: relative; }
${OPEN}::before { border-top-color: transparent; border-top-left-radius: 0; border-top-right-radius: 0; }
${OPEN} [data-mod-line]::after { border-radius: 0; }
@media (pointer: coarse) { [data-mod-line]::after { top: -6px; } /* 44 pixels for a finger, and nothing in the line moves. */ }`;
/** The look of T3 Code's own surface there, see Surface in its ComposerBanner.tsx. */
const SURFACE = "before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-t-2xl before:border before:border-b-0 before:border-(--chat-composer-attached-outline) before:bg-(--chat-composer-attached-surface)/(--glass-opacity) before:glass-backdrop";

/** How many are on screen, in all windows. The pointer alone never takes one from the reader. */
let shown = 0;
const isMine = (id: string, threadId: string) => { const { unfolded } = getState(); return unfolded?.id === id && unfolded.threadId === threadId ? unfolded : null; };
/** Unfolds a line. What is unfolded already stays the same page; only the button at the right tells it something new. */
function unfold(id: string, threadId: string, by: By) {
  const open = isMine(id, threadId);
  if (by === "press" || by === "action") meant();
  update({ unfolded: { id, threadId, by, show: by === "press" && open?.show ? { ...open.show, seconds: null } : undefined, isStarted: by === "action" || (open?.isStarted ?? false), count: (open?.count ?? 0) + (open && by !== "action" ? 0 : 1) } });
}

/** `threadId`: null where there is nothing to unfold; then a press is `onPress`. */
function Line({ id, threadId, children, onPress }: { id: string; threadId: string | null; children: ReactNode; onPress: () => void }) {
  const button = useRef<HTMLButtonElement>(null), view = useOwnerWindow(), open = useHub().unfolded, isOpen = threadId !== null && open?.id === id && open.threadId === threadId;
  /** Folded under a resting pointer it stays so, until that has been elsewhere. */
  const wasFolded = useRef(false), wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) wasFolded.current = true;
    wasOpen.current = isOpen;
  }, [isOpen]);
  useEffect(() => {
    const line = button.current?.closest<HTMLElement>("[data-slot=composer-banner]");
    if (!line || threadId === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined, typedAt = -Infinity, point: { readonly x: number; readonly y: number } | null = null;
    const typed = () => { typedAt = performance.now(); };
    const rest = () => { if (shown === 0 && !wasFolded.current && performance.now() - typedAt > TYPING_MS) unfold(id, threadId, "hover"); };
    /** The line and the page it unfolds are one area; a pointer in a child frame leaves this document's events, not the area. */
    const within = () => {
      if (point === null) return false;
      const { x, y } = point, open = line.querySelector<HTMLElement>("[data-mod-above]");
      return [line.getBoundingClientRect(), open?.getBoundingClientRect()].some((box) => box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
    };
    const away = () => {
      const open = isMine(id, threadId);
      if (open?.by !== "hover" || within()) return;
      // Whoever went into it with the keys is at work there. A page can take them by itself, too, so it stays and is no press.
      update({ unfolded: line.querySelector("[data-mod-unfolded]")?.contains(line.ownerDocument.activeElement) ? { ...open, by: "show" } : null });
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(away, AWAY_MS); };
    const track = (event: PointerEvent) => { if (event.pointerType === "mouse") point = { x: event.clientX, y: event.clientY }; };
    const enter = (event: PointerEvent) => { clearTimeout(timer); if (event.pointerType === "mouse") wasFolded.current = false; };
    // A line that appears under a pointer at rest, or moves under it, isn't meant.
    const move = (event: PointerEvent) => {
      track(event);
      if (event.pointerType !== "mouse" || event.buttons !== 0 || wasFolded.current || (event.movementX === 0 && event.movementY === 0)) return;
      clearTimeout(timer);
      if (shown === 0) timer = setTimeout(rest, REST_MS);
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      track(event);
      const open = isMine(id, threadId);
      if (open?.by === "hover" && !within()) schedule();
    };
    // Whatever a press does, the pointer that came for it does nothing more.
    const press = () => clearTimeout(timer);
    const leave = (event: PointerEvent) => { track(event); schedule(); };
    line.addEventListener("pointerenter", enter);
    line.addEventListener("pointermove", move);
    line.addEventListener("pointerleave", leave);
    line.addEventListener("pointerdown", press);
    view.addEventListener("pointermove", follow, true);
    view.addEventListener("keydown", typed, true);
    return () => {
      clearTimeout(timer);
      line.removeEventListener("pointerenter", enter);
      line.removeEventListener("pointermove", move);
      line.removeEventListener("pointerleave", leave);
      line.removeEventListener("pointerdown", press);
      view.removeEventListener("pointermove", follow, true);
      view.removeEventListener("keydown", typed, true);
      const open = isMine(id, threadId);
      if (open && isQuiet(open)) update({ unfolded: null });
    };
  }, [id, threadId, view]);
  return <button ref={button} type="button" data-mod-line={id} aria-expanded={threadId === null ? undefined : isOpen} onClick={onPress} className="max-w-full truncate text-start">{children}</button>;
}

/** The reader turned to one that showed itself: it stays until they close it. */
function hold(id: string, threadId: string) {
  const open = isMine(id, threadId);
  if (open?.show && open.show.seconds !== null) update({ unfolded: { ...open, show: { ...open.show, seconds: null } } });
}
const STEP_MS = 200;
/** How long it still stays. The time stands still while T3 Code isn't in front: the reader wouldn't see it go. */
function TimeLeft({ id, threadId, seconds }: { id: string; threadId: string; seconds: number }) {
  const bar = useRef<HTMLSpanElement>(null), view = useOwnerWindow();
  useEffect(() => {
    const { document } = view, line = bar.current?.closest<HTMLElement>("[data-slot=composer-banner]");
    let left = seconds * 1000, at = performance.now();
    const timer = setInterval(() => {
      const now = performance.now(), passed = now - at;
      at = now;
      if (line?.querySelector("[data-mod-unfolded]")?.contains(document.activeElement)) return hold(id, threadId);
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      // A computer that slept hasn't shown anything meanwhile.
      left -= Math.min(passed, STEP_MS * 3);
      if (bar.current) bar.current.style.scale = `${Math.max(0, left / (seconds * 1000))} 1`;
      if (left <= 0 && isMine(id, threadId)?.by === "show") update({ unfolded: null });
    }, STEP_MS);
    // Under a pointer at rest it may just have appeared.
    const move = (event: PointerEvent) => { if (event.movementX !== 0 || event.movementY !== 0) hold(id, threadId); };
    const come = () => hold(id, threadId);
    line?.addEventListener("pointermove", move);
    line?.addEventListener("focusin", come);
    return () => { clearInterval(timer); line?.removeEventListener("pointermove", move); line?.removeEventListener("focusin", come); };
  }, [id, threadId, seconds, view]);
  return <span ref={bar} data-mod-time-left="" aria-hidden className="pointer-events-none absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-muted-foreground/40 motion-safe:transition-[scale] motion-safe:duration-200 motion-safe:ease-linear" style={{ transformOrigin: "left" }} />;
}
/** Unfolds what is new, if it came while its thread was on screen. What was there when the thread opened isn't new, and nothing comes over what is open. */
function useShows(thread: ThreadRef | null, mods: readonly ModInfo[], statuses: Readonly<Record<string, Status>>) {
  const known = useRef<{ threadId: string | null; ids: Map<string, Set<string>> }>({ threadId: null, ids: new Map() });
  useEffect(() => {
    const threadId = thread?.threadId ?? null;
    if (known.current.threadId !== threadId) known.current = { threadId, ids: new Map() };
    if (threadId === null) return;
    for (const { id, status = statuses[id], places, uses } of mods) {
      if (!status || !places.line || !uses.includes("show-itself")) continue;
      const { show } = status.threads?.[threadId] ?? status, before = known.current.ids.get(id), isNew = before !== undefined && show !== undefined && !before.has(show.id);
      known.current.ids.set(id, new Set([...(before ?? []), ...(show ? [show.id] : [])]));
      const { unfolded, modal, page } = getState();
      if (isNew && unfolded === null && modal === null && page === null) update({ unfolded: { id, threadId, by: "show", show, isStarted: false, count: 1 } });
    }
  });
}

/** Hangs over the chat, so nothing there moves. It shows itself once the page has its height, then slides up. */
function Above({ id, left, isQuiet, children }: { id: string; left: ReactNode; isQuiet: boolean; children: (known: (height: number) => void) => ReactNode }) {
  const [isKnown, setIsKnown] = useState(false), box = useRef<HTMLDivElement>(null);
  /** One that shows itself, or grows, may come under a press that was on its way to the chat. Until it has stood for a moment the chat gets it. */
  const [isSettled, setIsSettled] = useState(!isQuiet), highest = useRef(0), [height, setHeight] = useState(0);
  useEffect(() => {
    if (!isQuiet) return setIsSettled(true);
    setIsSettled(false);
    if (!isKnown) return;
    const timer = setTimeout(() => setIsSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isKnown, height, isQuiet]);
  useEffect(() => { shown++; return () => void shown--; }, []);
  useEffect(() => { const timer = setTimeout(() => setIsKnown(true), SILENT_MS); return () => clearTimeout(timer); }, []);
  useLayoutEffect(() => {
    if (isKnown && !matchMedia("(prefers-reduced-motion: reduce)").matches) box.current?.animate([{ gridTemplateRows: "0fr" }, { gridTemplateRows: "1fr" }], { duration: SLIDE_MS, easing: "ease-out" });
  }, [isKnown]);
  // Only unseen until then: a browser gives a page without any height no size either.
  return (
    <div ref={box} data-mod-above="" className={SURFACE} style={{ position: "absolute", left: 0, right: 0, bottom: "100%", isolation: "isolate", /* Its surface lets a little through, and a notice of T3 Code's may lie behind it. */ background: "var(--chat-composer-attached-surface)", borderRadius: "1rem 1rem 0 0", display: "grid", gridTemplateRows: "1fr", ...(isKnown ? {} : { opacity: 0 }), ...(isSettled ? {} : { pointerEvents: "none" }) }}>
      <div style={{ minHeight: 0, minWidth: 0, overflow: "hidden", padding: "0 1px" }}>
        <div data-mod-unfolded={id} style={{ minWidth: 0, paddingTop: 6 }}>{children((height) => { setIsKnown(true); if (height > highest.current) { highest.current = height; setHeight(height); } })}</div>
        {isKnown ? left : null}
      </div>
    </div>
  );
}

/** Like ComposerBanner.Count on T3 Code's own question. */
function Count({ id }: { id: string }) {
  const count = useCount(id);
  return count === null ? null : <span data-mod-step="" className="flex-none font-medium text-muted-foreground tabular-nums">{count}</span>;
}

/** T3 Code draws them like its own notices. */
export function Lines({ T3, props }: { T3: ComponentType<Props>; props: Props }) {
  const { mods, statuses, unfolded } = useHub(), words = wordsIn(useLanguage()), thread = useWritingThread(), view = useOwnerWindow();
  useShows(thread, mods, statuses);
  const ours = mods.flatMap((mod): ComposerBannerStackItem[] => {
    const status = mod.status ?? statuses[mod.id], { id } = mod;
    // A thread with a line of its own shows that one, also when it is empty.
    const own = thread && status?.threads?.[thread.threadId] ? status.threads[thread.threadId] : undefined, said = own ?? status;
    const file = mod.places.line, threadId = file && thread ? thread.threadId : null;
    const open = threadId !== null && unfolded?.id === id && unfolded.threadId === threadId ? unfolded : null;
    // Unfolded, it stays until the reader closes it: what was answered last can still be taken back.
    if (!said?.line && !open) return [];
    const find = (what: string) => view.document.querySelector<HTMLElement>(`[${what}="${CSS.escape(id)}"]`);
    const fold = () => {
      // The keys go back to the line if they were in there, and nowhere if they weren't.
      const hadKeys = find("data-mod-unfolded")?.contains(view.document.activeElement);
      update({ unfolded: null });
      if (hadKeys) find("data-mod-line")?.focus({ preventScroll: true });
    };
    const press = (by: "press" | "action") => {
      if (threadId === null) { showMain(view); openMod(id, "panel", own ? thread : null, by === "action"); return; }
      // Unfolded by the pointer alone, a press on the line keeps it.
      if (by === "press" && open && open.by !== "hover") return fold();
      // The button at the right goes away under the press, and T3 Code would give the keys to its writing box.
      find("data-mod-line")?.focus({ preventScroll: true });
      unfold(id, threadId, by);
      if (open) focusPage(find("data-mod-unfolded"));
    };
    const action = said?.action ?? (threadId === null ? words.open : undefined);
    return [{
      id: `mod:${id}`, variant: "info", icon: <Icon name={mod.icon} className="size-3" />,
      title: <Line id={id} threadId={threadId} onPress={() => press("press")}>{said?.line ?? mod.title}</Line>,
      actions: <>
        {open ? <Count id={id} /> : null}
        {threadId === null ? null : <span aria-hidden className="flex size-6 items-center justify-center text-muted-foreground" style={{ pointerEvents: "none" }}>{open ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}</span>}
        {action === undefined || open?.isStarted ? null : <Button size="xs" variant="ghost" data-mod-action={id} onClick={() => press("action")}>{action}</Button>}
      </>,
      ...(open && file ? { children: <><Asking mod={id} thread={thread!} /><Above id={id} isQuiet={open.by === "show"} left={open.show && open.show.seconds !== null ? <TimeLeft key={open.show.id} id={id} threadId={open.threadId} seconds={open.show.seconds} /> : null}>{(known) => (
        <Frame mod={mod} file={file} fit={{ first: 120, least: 40, most: Math.round(Math.min(460, view.innerHeight * 0.5)) }} blend writes={thread!} from={own ? thread : null} times={open.count} isAction={open.isStarted} {...(open.show ? { opened: { thread: own ? thread : null, action: false, show: open.show.id, count: open.count } } : {})} isQuiet={isQuiet(open)} onHeight={known} onPress={() => { meant(); const mine = isMine(id, open.threadId); if (mine && isQuiet(mine)) unfold(id, open.threadId, "press"); }} onMove={() => hold(id, open.threadId)} onEscape={fold} />
      )}</Above></> } : {}),
    }];
  });
  return ours.length === 0 ? <T3 {...props} /> : <><style>{STYLE}</style><T3 {...props} items={[...props.items, ...ours]} /></>;
}
