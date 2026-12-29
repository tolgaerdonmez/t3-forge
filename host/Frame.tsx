/** A mod's page in a sandboxed frame, and everything it may ask T3 Code for. */
import { useLocation } from "@tanstack/react-router";
import { useLanguage } from "./language.ts";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOwnerWindow } from "~/lib/ownerWindow";
import type { AppRouter } from "~/router";
import { cleanPictures, cleanQuestion, cleanStatus, type Context, type FromMod, OPEN_PLACES, type OpenPlace, type ModInfo, type ThreadRef, type ToMod } from "../shared/protocol.ts";
import { address, getState, showMain, update, useHub } from "./hub.ts";
import { fontsInUse } from "./fonts.ts";
import { answered, guardKeys, handKeys, isField, isTaking, pressedIn, watchPage } from "./keys.ts";
import { closeMod, openMod } from "./tabs.ts";
import { Trouble } from "./Trouble.tsx";
import { useOpenLink } from "./links.ts";
import { usePalette } from "./palette.ts";
import { useApartThread } from "./windows.tsx";
import { wordsIn } from "./words.ts";
import { type Writer, writerFor } from "./writing.tsx";
import { drawnBy } from "../shared/manifest.ts";
import { Drawn } from "./full.tsx";
import { isThread, listedThreads, sendTo } from "./threads.ts";
import { hearTopics } from "./topics.ts";
import { usage } from "./usage.ts";

let router: AppRouter | null = null;
export const setRouter = (next: AppRouter) => { router = next; };

/** Opens a thread. Another thread closes a mod's page by itself; the same one clears it here, and it would be one more step back. */
export async function openThreadRef({ environmentId, threadId }: ThreadRef) {
  const [, environment, thread] = /^\/([^/]+)\/([^/]+)$/.exec(router?.history.location.pathname ?? "") ?? [];
  if (environment === environmentId && thread !== undefined && decodeURIComponent(thread) === threadId) return update({ page: null, modal: null });
  update({ modal: null });
  await router?.navigate({ to: "/$environmentId/$threadId", params: { environmentId: environmentId as never, threadId: threadId as never } });
}

/** One entry per call in api/types.d.ts. `use`: what the mod must have named in "uses". */
const CALLS: Record<string, { readonly use?: string; readonly run: (mod: ModInfo, input: never, place: { /** Did the reader press something in the mod a moment ago? */ readonly isPressed: boolean; /** The same, but it may have been a key that the page took: for what does no harm then. */ readonly isActive: boolean; readonly close?: (() => void) | undefined; readonly focus: () => void; readonly from?: ThreadRef | null | undefined; readonly writer: Writer | null; readonly openLink: (url: unknown, isPressed: boolean) => Promise<void> }) => unknown }> = {
  "threads.list": { use: "threads", run: () => listedThreads() },
  "threads.open": {
    use: "open-thread",
    run: async (_mod, { environmentId, threadId }: ThreadRef) => {
      if (!isThread(environmentId, threadId)) throw new Error("There is no such thread");
      await openThreadRef({ environmentId, threadId });
    },
  },
  "threads.send": { use: "send-messages", run: (mod, { thread, text }: { thread: ThreadRef; text: unknown }, { isPressed }) => sendTo(mod.id, thread, text, isPressed) },
  writingBox: { use: "writing-box", run: (_mod, question: unknown, { writer }) => { if (!writer) throw new Error("Only a line above the writing box can have it"); writer.take(question === null ? null : cleanQuestion(question)); } },
  "writingBox.focus": { use: "writing-box", run: (_mod, _input, { writer, isActive }) => { if (isActive) writer?.focus(); } },
  "writingBox.send": { use: "writing-box", run: (_mod, _input, { writer, isActive }) => { if (isActive) writer?.send(); } },
  usage: { use: "usage", run: () => usage() },
  openLink: { use: "open-link", run: (_mod, url: unknown, { openLink, isPressed }) => openLink(url, isPressed) },
  // From a line above a writing box it opens for that thread.
  open: {
    run: (mod, input: OpenPlace | { place: OpenPlace; mod?: unknown; thread?: ThreadRef | null; entry?: unknown }, { from, isPressed }) => {
      const { place, mod: other, thread, entry } = typeof input === "object" && input !== null ? input : { place: input, mod: undefined, thread: undefined, entry: undefined }, where = OPEN_PLACES.includes(place) ? place : "panel";
      if (other === undefined || other === mod.id) return openMod(mod.id, where, from);
      if (!mod.uses.includes("open-mods")) throw new Error('Opening another mod needs "open-mods" in the "uses" of mod.json');
      if (!isPressed) throw new Error("Another mod opens only after the reader pressed something in this one");
      if (!getState().mods.some((one) => one.id === other && one.key !== undefined && !one.off)) throw new Error("There is no such mod, or it is off");
      // As if the reader had pressed the line of that thread.
      openMod(other as string, where, thread && isThread(thread.environmentId, thread.threadId) ? { environmentId: thread.environmentId, threadId: thread.threadId } : null, false, typeof entry === "string" && entry.length <= 200 ? entry : undefined);
    },
  },
  // From the window in the middle, that one; what is behind it stays.
  close: { run: (mod, _input, { close }) => (close ? close() : closeMod(mod.id)) },
  pictures: { run: (_mod, input: unknown, { focus }) => { const { pictures, index } = cleanPictures(input); update({ pictures: { images: pictures, index, back: focus } }); } },
  status: { run: (mod, status: unknown) => update({ statuses: { ...getState().statuses, [mod.id]: cleanStatus(status) } }) },
};

/** What these show stands in the main window. */
const IN_MAIN = ["open", "threads.open", "pictures"];
const OPENING = ["open", "pictures"];

/** The mod's page stands inside a page of the hub, which keeps it from going anywhere else. */
const pageIn = (frame: HTMLIFrameElement | null): Window | undefined => (frame?.contentWindow?.length ? frame.contentWindow[0] : undefined);

let asks = 0;
/** Safari and Firefox know whether a page was pressed, but don't write it on its messages. The hub's page around it is told by the browser of a press inside, and of no other one. */
const askAround = (view: Window, around: Window) => new Promise<boolean>((resolve) => {
  const id = ++asks, end = (isActive: boolean) => { view.removeEventListener("message", hear); clearTimeout(timer); resolve(isActive); };
  const hear = ({ source, data }: MessageEvent) => { if (source === around && data?.t3 === "active" && data.id === id) end(data.value === true); };
  const timer = setTimeout(() => end(false), 1000);
  view.addEventListener("message", hear);
  around.postMessage({ t3: "active", id }, "*");
});
/** Did the reader press something in that page itself? The browser says so, not the page. */
const isPress = (event: MessageEvent, view: Window, frame: HTMLIFrameElement | null): boolean | Promise<boolean> => {
  if ("userActivation" in MessageEvent.prototype) return (event as { userActivation?: { readonly isActive: boolean } | null }).userActivation?.isActive === true;
  return frame?.contentWindow ? askAround(view, frame.contentWindow) : false;
};

/** Hands the keys to the mod's page in there. */
export const focusPage = (inside: Element | null) => { handKeys(); pageIn(inside?.querySelector<HTMLIFrameElement>("[data-mod-frame]") ?? null)?.postMessage({ t3: "focus" } satisfies ToMod, "*"); };

/*
 * A press that began outside a mod's page belongs to T3 Code until it ends, like a drag at the panel's edge. T3 Code's
 * desktop window gives the pointer to a page as soon as it is over it, and the drag would stop there.
 */
let isPressed = false;
function press(next: boolean) {
  if (isPressed === next) return;
  isPressed = next;
  for (const frame of document.querySelectorAll<HTMLElement>("[data-mod-frame]")) frame.style.pointerEvents = next ? "none" : "";
}
// A press on a page itself can show up here, too, but its end doesn't.
window.addEventListener("pointerdown", (event) => press(event.button === 0 && !(event.target instanceof HTMLIFrameElement)), true);
// An end nobody told of, outside the window, shows in the next move.
window.addEventListener("pointermove", (event) => { if (event.buttons === 0) press(false); }, true);
for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, () => press(false), type !== "blur");

/** What was typed into a mod's page outlives an edit of that page, and the time while the mod is off. */
const drafts = new Map<string, unknown>();
export const hasDraft = (id: string) => [...drafts].some(([key, draft]) => (JSON.parse(key) as unknown[])[0] === id && Object.values((draft as { text?: Record<string, unknown> } | null)?.text ?? {}).some((text) => typeof text === "string" && text.trim() !== ""));
/** Not every place has the chat's color, and which one it has differs between desktop, phone and themes. So it is asked, not known. */
function colorBehind(element: Element | null): string | null {
  for (let at = element?.parentElement; at; at = at.parentElement) {
    const { backgroundColor } = getComputedStyle(at);
    if (!/^transparent$|[,/] ?0(\.0+)?\)$/.test(backgroundColor)) return backgroundColor;
  }
  return null;
}

/** For a place as high as its content: the height it starts with, and the borders. Never 0: a browser stops drawing a frame without a height, and it would never grow again. */
export interface Fit { readonly first: number; readonly least: number; readonly most: number }

type FrameProps = Parameters<typeof PageFrame>[0];
/** One of the mod's places: a page of its own, or drawn in here by its script. */
export function Frame(props: FrameProps) {
  const place = drawnBy(props.file);
  return place === undefined ? <PageFrame {...props} /> : <div data-mod-drawn={props.mod.id} style={props.fit ? { maxHeight: props.fit.most, overflow: "auto" } : { height: "100%", minHeight: 0, overflow: "auto" }}><Drawn mod={props.mod} place={place} input={props.input ?? null} /></div>;
}
function PageFrame({ mod, file, input = null, fit, blend = false, from, opened, times = 1, isAction = false, isQuiet = false, onHeight, onPress, onMove, onEscape, writes }: { mod: ModInfo; file: string; input?: unknown; fit?: Fit; blend?: boolean; from?: ThreadRef | null; opened?: Context["opened"]; /** How often it was opened, and whether by the button at the line. */ times?: number; isAction?: boolean; /** The pointer alone opened it, so it gets no keys. */ isQuiet?: boolean; onHeight?: (height: number) => void; onPress?: () => void; /** The pointer or the wheel is used in one that showed itself. */ onMove?: () => void; onEscape?: () => void; /** The thread whose writing box this stands above. */ writes?: ThreadRef }) {
  const { revision, openedFrom } = useHub(), paletteAt = usePalette(), phone = useMediaQuery("max-sm"), pathname = useLocation({ select: (location) => location.pathname });
  const frame = useRef<HTMLIFrameElement>(null), view = useOwnerWindow();
  const [height, setHeight] = useState(fit?.first ?? 0);
  /** The version of the mod whose page was closed, because it took the keys. */
  const now = revision[mod.id] ?? 0, [shutAt, setShutAt] = useState<number | null>(null), isShut = shutAt === now;
  const [, environmentId, threadId] = /^\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
  const isOpen = environmentId !== undefined && threadId !== undefined && !["settings", "draft"].includes(environmentId);
  // The address is the main window's. A thread's own window shows another one.
  const apart = useApartThread();
  const context: { -readonly [Key in keyof Context]: Context[Key] } = { theme: paletteAt(null), input, thread: apart ?? (isOpen ? { environmentId, threadId: decodeURIComponent(threadId) } : null), opened: opened ?? (from !== undefined ? { thread: from, action: isAction, count: times } : fit ? null : (openedFrom[mod.id] ?? null)), language: useLanguage(), phone };
  const openLink = useOpenLink(context.thread), latest = useRef({ mod, context, openLink, onEscape, from, isQuiet, onHeight, onPress, onMove });
  useEffect(() => {
    const behind = blend && colorBehind(frame.current);
    // The sidebar has colors of its own, so the palette is read where the page stands.
    const theme = paletteAt(frame.current);
    context.theme = behind ? { ...theme, variables: { ...theme.variables, "--background": behind } } : theme;
    latest.current = { mod, context, openLink, onEscape, from, isQuiet, onHeight, onPress, onMove };
    pageIn(frame.current)?.postMessage({ t3: "context", value: context, through: blend } satisfies ToMod, "*");
  });
  useEffect(() => {
    guardKeys(view);
    return frame.current ? watchPage(frame.current, () => pageIn(frame.current)?.postMessage({ t3: "keys" } satisfies ToMod, "*"), () => {
      // Hide it from the keys now and take the frame out a moment later: removing a frame with a key event still on its way stalls the reader's typing.
      if (frame.current) frame.current.style.display = "none";
      setTimeout(() => { if (frame.current) setShutAt(now); }, 500);
      void fetch(address(mod, "@error"), { method: "POST", body: JSON.stringify({ message: "A page took the keys while the reader wrote in T3 Code, and was closed. Take them only after a press in it", since: Date.now() }) }).catch(() => {});
    }) : undefined;
  }, [view, now, isShut]);
  // Apart from what follows: a card whose input changes stays the same page, which won't ask again.
  const topics = useRef<ReturnType<typeof hearTopics>>(null), [isLost, setIsLost] = useState(false);
  useEffect(() => { const mine = (topics.current = hearTopics(mod.id, (message) => pageIn(frame.current)?.postMessage(message, "*"))); return mine.stop; }, [mod.id]);
  const writer = useRef<Writer>(null);
  useEffect(() => {
    if (!writes) return;
    const mine = (writer.current = writerFor(mod.id, mod.title, { environmentId: writes.environmentId, threadId: writes.threadId }, (message) => pageIn(frame.current)?.postMessage(message, "*")));
    return () => { writer.current = null; mine.stop(); };
  }, [mod.id, mod.title, writes?.environmentId, writes?.threadId, now]);
  const draftKey = JSON.stringify([mod.id, file, input]);
  useEffect(() => {
    const listen = async (event: MessageEvent<FromMod>) => {
      const source = pageIn(frame.current);
      if (!source || event.source !== source || typeof event.data !== "object" || event.data === null) return;
      const message = event.data, answer = (reply: ToMod) => source.postMessage(reply, "*");
      // Also for "keys", which must not overtake the word of a press before it.
      const asked = ["pressed", "keys", "call"].includes(message.t3) ? isPress(event, view, frame.current) : false, isPressed = typeof asked === "boolean" ? asked : await asked;
      if (message.t3 === "pressed" && isPressed && frame.current && pressedIn(view, frame.current)) { setIsLost(false); latest.current.onPress?.(); }
      if (message.t3 === "moved") latest.current.onMove?.();
      if (message.t3 === "keys" && frame.current) answered(frame.current);
      if (message.t3 === "listen") topics.current?.listen(message.topic);
      if (message.t3 === "lost") setIsLost(true);
      if (message.t3 === "taken") writer.current?.done(message.id, message.error);
      if (message.t3 === "ready") {
        topics.current?.again();
        setIsLost(false);
        // It starts again after each edit of the mod. Then the reader may be writing in T3 Code, and the keys stay there.
        const isWriting = isField(view.document.activeElement), focus = latest.current.onEscape !== undefined && !latest.current.isQuiet && !isWriting, draft = drafts.get(draftKey);
        if (focus) handKeys();
        answer({ t3: "context", value: latest.current.context, through: blend, draft: draft && isWriting ? { ...draft, focus: "" } : draft, focus });
        void fontsInUse().then((fonts) => { if (fonts.length > 0) answer({ t3: "fonts", fonts }); });
      }
      if (message.t3 === "escape") latest.current.onEscape?.();
      if (message.t3 === "draft") drafts.set(draftKey, message.value);
      if (message.t3 === "height" && fit) { const height = Math.min(fit.most, Math.max(fit.least, Number(message.value) || 0)); setHeight(height); latest.current.onHeight?.(height); }
      if (message.t3 !== "call") return;
      try {
        const call = Object.hasOwn(CALLS, message.method) ? CALLS[message.method] : undefined;
        if (!call) throw new Error(`There is no "${message.method}"`);
        if (call.use && !latest.current.mod.uses.includes(call.use)) throw new Error(`"${message.method}" needs "${call.use}" in the "uses" of mod.json`);
        // Nothing comes between the reader and that button: a window over it that goes away under a press would press it.
        if (OPENING.includes(message.method) && document.querySelector("[data-mod-question]")) throw new Error("Nothing opens while T3 Code asks whether to install a mod");
        if (IN_MAIN.includes(message.method)) showMain(view);
        answer({ t3: "result", id: message.id, value: await call.run(latest.current.mod, message.input as never, { isPressed: isPressed && frame.current !== null && !isTaking(view, frame.current), isActive: isPressed, close: latest.current.onEscape ?? (fit ? () => {} : undefined), focus: () => { handKeys(); answer({ t3: "focus", back: true }); }, from: latest.current.from, writer: writer.current, openLink: latest.current.openLink }) });
      } catch (error) {
        answer({ t3: "result", id: message.id, error: error instanceof Error ? error.message : String(error) });
      }
    };
    // T3 Code draws a thread's own window from here, but what happens in it is told there.
    view.addEventListener("message", listen);
    return () => view.removeEventListener("message", listen);
  }, [draftKey, fit, view]);
  if (isShut) return <p role="status" data-mod-shut={mod.id} className="flex items-center gap-2 p-2 text-muted-foreground text-xs">{wordsIn(context.language).took}<Button size="xs" variant="outline" onClick={() => setShutAt(null)}>{wordsIn(context.language).again}</Button></p>;
  const page = (
    <iframe
      key={now}
      ref={frame}
      data-mod-frame={mod.id}
      title={mod.title}
      sandbox="allow-scripts allow-forms"
      src={address(mod, `@frame?file=${encodeURIComponent(file)}`)}
      style={{ border: 0, width: "100%", ...(fit ? { height } : { flex: "1 1 0", minHeight: 0 }), display: "block", colorScheme: "normal" }}
    />
  );
  // The next press in the page takes it away.
  const lost = isLost ? <p role="alert" data-mod-lost={mod.id} className="shrink-0 truncate px-3 py-1 text-destructive-foreground text-xs">{wordsIn(context.language).lost}</p> : null;
  // A card grows below, where nothing moves away under the reader's hand. In a tall place that would be far from where they look.
  return fit ? <>{page}{lost}</> : <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>{lost}<Trouble mod={mod} />{page}</div>;
}
