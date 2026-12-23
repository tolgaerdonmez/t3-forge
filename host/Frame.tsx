/** A plugin's page in a sandboxed frame, and everything it may ask T3 Code for. */
import { useLocation } from "@tanstack/react-router";
import { useLanguage } from "./language.ts";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "~/components/ui/button";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOwnerWindow } from "~/lib/ownerWindow";
import type { AppRouter } from "~/router";
import { cleanPictures, cleanQuestion, cleanStatus, type Context, type FromPlugin, OPEN_PLACES, type OpenPlace, type PluginInfo, type ThreadRef, type ToPlugin } from "../shared/protocol.ts";
import { address, getState, showMain, update, useHub } from "./hub.ts";
import { answered, guardKeys, handKeys, isField, isTaking, pressedIn, watchPage } from "./keys.ts";
import { closePlugin, openPlugin } from "./tabs.ts";
import { Trouble } from "./Trouble.tsx";
import { useOpenLink } from "./links.ts";
import { usePalette } from "./palette.ts";
import { useApartThread } from "./windows.tsx";
import { wordsIn } from "./words.ts";
import { type Writer, writerFor } from "./writing.tsx";
import { isThread, listedThreads, sendTo } from "./threads.ts";
import { hearTopics } from "./topics.ts";

let router: AppRouter | null = null;
export const setRouter = (next: AppRouter) => { router = next; };

/** One entry per call in api/types.d.ts. `use`: what the plugin must have named in "uses". */
const CALLS: Record<string, { readonly use?: string; readonly run: (plugin: PluginInfo, input: never, place: { /** Did the reader press something in the plugin a moment ago? */ readonly isPressed: boolean; readonly close?: (() => void) | undefined; readonly focus: () => void; readonly from?: ThreadRef | null | undefined; readonly writer: Writer | null; readonly openLink: (url: unknown, isPressed: boolean) => Promise<void> }) => unknown }> = {
  "threads.list": { use: "threads", run: () => listedThreads() },
  "threads.open": {
    use: "open-thread",
    run: async (_plugin, { environmentId, threadId }: ThreadRef) => {
      if (!isThread(environmentId, threadId)) throw new Error("There is no such thread");
      // Another thread closes the page by itself. Closed before, it would be one more step back.
      const [, environment, thread] = /^\/([^/]+)\/([^/]+)$/.exec(router?.history.location.pathname ?? "") ?? [];
      if (environment === environmentId && thread !== undefined && decodeURIComponent(thread) === threadId) return update({ page: null, modal: null });
      update({ modal: null });
      await router?.navigate({ to: "/$environmentId/$threadId", params: { environmentId: environmentId as never, threadId: threadId as never } });
    },
  },
  "threads.send": { use: "send-messages", run: (plugin, { thread, text }: { thread: ThreadRef; text: unknown }, { isPressed }) => sendTo(plugin.id, thread, text, isPressed) },
  writingBox: { use: "writing-box", run: (_plugin, question: unknown, { writer }) => { if (!writer) throw new Error("Only a line above the writing box can have it"); writer.take(question === null ? null : cleanQuestion(question)); } },
  "writingBox.focus": { use: "writing-box", run: (_plugin, _input, { writer, isPressed }) => { if (isPressed) writer?.focus(); } },
  "writingBox.send": { use: "writing-box", run: (_plugin, _input, { writer, isPressed }) => { if (isPressed) writer?.send(); } },
  openLink: { use: "open-link", run: (_plugin, url: unknown, { openLink, isPressed }) => openLink(url, isPressed) },
  // From a line above a writing box it opens for that thread.
  open: {
    run: (plugin, input: OpenPlace | { place: OpenPlace; plugin?: unknown; thread?: ThreadRef | null }, { from, isPressed }) => {
      const { place, plugin: other, thread } = typeof input === "object" && input !== null ? input : { place: input, plugin: undefined, thread: undefined }, where = OPEN_PLACES.includes(place) ? place : "panel";
      if (other === undefined || other === plugin.id) return openPlugin(plugin.id, where, from);
      if (!plugin.uses.includes("open-plugins")) throw new Error('Opening another plugin needs "open-plugins" in the "uses" of plugin.json');
      if (!isPressed) throw new Error("Another plugin opens only after the reader pressed something in this one");
      if (!getState().plugins.some((one) => one.id === other && !one.off && !one.asks)) throw new Error("There is no such plugin, or it is off");
      // As if the reader had pressed the line of that thread.
      openPlugin(other as string, where, thread && isThread(thread.environmentId, thread.threadId) ? { environmentId: thread.environmentId, threadId: thread.threadId } : null);
    },
  },
  // From the window in the middle, that one; what is behind it stays.
  close: { run: (plugin, _input, { close }) => (close ? close() : closePlugin(plugin.id)) },
  pictures: { run: (_plugin, input: unknown, { focus }) => { const { pictures, index } = cleanPictures(input); update({ pictures: { images: pictures, index, back: focus } }); } },
  status: { run: (plugin, status: unknown) => update({ statuses: { ...getState().statuses, [plugin.id]: cleanStatus(status) } }) },
};

/** What these show stands in the main window. */
const IN_MAIN = ["open", "threads.open", "pictures"];
const OPENING = ["open", "pictures"];

/** The plugin's page stands inside a page of the hub, which keeps it from going anywhere else. */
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

/** Hands the keys to the plugin's page in there. */
export const focusPage = (inside: Element | null) => { handKeys(); pageIn(inside?.querySelector<HTMLIFrameElement>("[data-plugin-frame]") ?? null)?.postMessage({ t3: "focus" } satisfies ToPlugin, "*"); };

/*
 * A press that began outside a plugin's page belongs to T3 Code until it ends, like a drag at the panel's edge. T3 Code's
 * desktop window gives the pointer to a page as soon as it is over it, and the drag would stop there.
 */
let isPressed = false;
function press(next: boolean) {
  if (isPressed === next) return;
  isPressed = next;
  for (const frame of document.querySelectorAll<HTMLElement>("[data-plugin-frame]")) frame.style.pointerEvents = next ? "none" : "";
}
// A press on a page itself can show up here, too, but its end doesn't.
window.addEventListener("pointerdown", (event) => press(event.button === 0 && !(event.target instanceof HTMLIFrameElement)), true);
// An end nobody told of, outside the window, shows in the next move.
window.addEventListener("pointermove", (event) => { if (event.buttons === 0) press(false); }, true);
for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, () => press(false), type !== "blur");

/** What was typed into a plugin's page outlives an edit of that page, and the time while the plugin is off. */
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

export function Frame({ plugin, file, input = null, fit, blend = false, from, opened, times = 1, isAction = false, isQuiet = false, onHeight, onPress, onMove, onEscape, writes }: { plugin: PluginInfo; file: string; input?: unknown; fit?: Fit; blend?: boolean; from?: ThreadRef | null; opened?: Context["opened"]; /** How often it was opened, and whether by the button at the line. */ times?: number; isAction?: boolean; /** The pointer alone opened it, so it gets no keys. */ isQuiet?: boolean; onHeight?: () => void; onPress?: () => void; /** The pointer or the wheel is used in one that showed itself. */ onMove?: () => void; onEscape?: () => void; /** The thread whose writing box this stands above. */ writes?: ThreadRef }) {
  const { revision, openedFrom } = useHub(), paletteAt = usePalette(), phone = useMediaQuery("max-sm"), pathname = useLocation({ select: (location) => location.pathname });
  const frame = useRef<HTMLIFrameElement>(null), view = useOwnerWindow();
  const [height, setHeight] = useState(fit?.first ?? 0);
  /** The version of the plugin whose page was closed, because it took the keys. */
  const now = revision[plugin.id] ?? 0, [shutAt, setShutAt] = useState<number | null>(null), isShut = shutAt === now;
  const [, environmentId, threadId] = /^\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
  const isOpen = environmentId !== undefined && threadId !== undefined && !["settings", "draft"].includes(environmentId);
  // The address is the main window's. A thread's own window shows another one.
  const apart = useApartThread();
  const context: { -readonly [Key in keyof Context]: Context[Key] } = { theme: paletteAt(null), input, thread: apart ?? (isOpen ? { environmentId, threadId: decodeURIComponent(threadId) } : null), opened: opened ?? (from !== undefined ? { thread: from, action: isAction, count: times } : fit ? null : (openedFrom[plugin.id] ?? null)), language: useLanguage(), phone };
  const openLink = useOpenLink(context.thread), latest = useRef({ plugin, context, openLink, onEscape, from, isQuiet, onHeight, onPress, onMove });
  useEffect(() => {
    const behind = blend && colorBehind(frame.current);
    // The sidebar has colors of its own, so the palette is read where the page stands.
    const theme = paletteAt(frame.current);
    context.theme = behind ? { ...theme, variables: { ...theme.variables, "--background": behind } } : theme;
    latest.current = { plugin, context, openLink, onEscape, from, isQuiet, onHeight, onPress, onMove };
    pageIn(frame.current)?.postMessage({ t3: "context", value: context, through: blend } satisfies ToPlugin, "*");
  });
  useEffect(() => {
    guardKeys(view);
    return frame.current ? watchPage(frame.current, () => pageIn(frame.current)?.postMessage({ t3: "keys" } satisfies ToPlugin, "*"), () => {
      flushSync(() => setShutAt(now));
      void fetch(address(plugin, "@error"), { method: "POST", body: JSON.stringify({ message: "A page took the keys while the reader wrote in T3 Code, and was closed. Take them only after a press in it", since: Date.now() }) }).catch(() => {});
    }) : undefined;
  }, [view, now, isShut]);
  // Apart from what follows: a card whose input changes stays the same page, which won't ask again.
  const topics = useRef<ReturnType<typeof hearTopics>>(null), [isLost, setIsLost] = useState(false);
  useEffect(() => { const mine = (topics.current = hearTopics(plugin.id, (message) => pageIn(frame.current)?.postMessage(message, "*"))); return mine.stop; }, [plugin.id]);
  const writer = useRef<Writer>(null);
  useEffect(() => {
    if (!writes) return;
    const mine = (writer.current = writerFor(plugin.id, plugin.title, { environmentId: writes.environmentId, threadId: writes.threadId }, (message) => pageIn(frame.current)?.postMessage(message, "*")));
    return () => { writer.current = null; mine.stop(); };
  }, [plugin.id, plugin.title, writes?.environmentId, writes?.threadId, now]);
  const draftKey = JSON.stringify([plugin.id, file, input]);
  useEffect(() => {
    const listen = async (event: MessageEvent<FromPlugin>) => {
      const source = pageIn(frame.current);
      if (!source || event.source !== source || typeof event.data !== "object" || event.data === null) return;
      const message = event.data, answer = (reply: ToPlugin) => source.postMessage(reply, "*");
      // Also for "keys", which must not overtake the word of a press before it.
      const asked = ["pressed", "keys", "call"].includes(message.t3) ? isPress(event, view, frame.current) : false, isPressed = typeof asked === "boolean" ? asked : await asked;
      if (message.t3 === "pressed" && isPressed && frame.current) { pressedIn(frame.current); setIsLost(false); latest.current.onPress?.(); }
      if (message.t3 === "moved") latest.current.onMove?.();
      if (message.t3 === "keys" && frame.current) answered(frame.current);
      if (message.t3 === "listen") topics.current?.listen(message.topic);
      if (message.t3 === "lost") setIsLost(true);
      if (message.t3 === "taken") writer.current?.done(message.id, message.error);
      if (message.t3 === "ready") {
        topics.current?.again();
        setIsLost(false);
        // It starts again after each edit of the plugin. Then the reader may be writing in T3 Code, and the keys stay there.
        const isWriting = isField(view.document.activeElement), focus = latest.current.onEscape !== undefined && !latest.current.isQuiet && !isWriting, draft = drafts.get(draftKey);
        if (focus) handKeys();
        answer({ t3: "context", value: latest.current.context, through: blend, draft: draft && isWriting ? { ...draft, focus: "" } : draft, focus });
      }
      if (message.t3 === "escape") latest.current.onEscape?.();
      if (message.t3 === "draft") drafts.set(draftKey, message.value);
      if (message.t3 === "height" && fit) { setHeight(Math.min(fit.most, Math.max(fit.least, Number(message.value) || 0))); latest.current.onHeight?.(); }
      if (message.t3 !== "call") return;
      try {
        const call = Object.hasOwn(CALLS, message.method) ? CALLS[message.method] : undefined;
        if (!call) throw new Error(`There is no "${message.method}"`);
        if (call.use && !latest.current.plugin.uses.includes(call.use)) throw new Error(`"${message.method}" needs "${call.use}" in the "uses" of plugin.json`);
        // Nothing comes between the reader and that button: a window over it that goes away under a press would press it.
        if (OPENING.includes(message.method) && document.querySelector("[data-plugin-question]")) throw new Error("Nothing opens while T3 Code asks whether to install a plugin");
        if (IN_MAIN.includes(message.method)) showMain(view);
        answer({ t3: "result", id: message.id, value: await call.run(latest.current.plugin, message.input as never, { isPressed: isPressed && frame.current !== null && !isTaking(view, frame.current), close: latest.current.onEscape ?? (fit ? () => {} : undefined), focus: () => { handKeys(); answer({ t3: "focus", back: true }); }, from: latest.current.from, writer: writer.current, openLink: latest.current.openLink }) });
      } catch (error) {
        answer({ t3: "result", id: message.id, error: error instanceof Error ? error.message : String(error) });
      }
    };
    // T3 Code draws a thread's own window from here, but what happens in it is told there.
    view.addEventListener("message", listen);
    return () => view.removeEventListener("message", listen);
  }, [draftKey, fit, view]);
  if (isShut) return <p role="status" data-plugin-shut={plugin.id} className="flex items-center gap-2 p-2 text-muted-foreground text-xs">{wordsIn(context.language).took}<Button size="xs" variant="outline" onClick={() => setShutAt(null)}>{wordsIn(context.language).again}</Button></p>;
  const page = (
    <iframe
      key={now}
      ref={frame}
      data-plugin-frame={plugin.id}
      title={plugin.title}
      sandbox="allow-scripts allow-forms"
      src={address(plugin, `@frame?file=${encodeURIComponent(file)}`)}
      style={{ border: 0, width: "100%", ...(fit ? { height } : { flex: "1 1 0", minHeight: 0 }), display: "block", colorScheme: "normal" }}
    />
  );
  // The next press in the page takes it away.
  const lost = isLost ? <p role="alert" data-plugin-lost={plugin.id} className="shrink-0 truncate px-3 py-1 text-destructive-foreground text-xs">{wordsIn(context.language).lost}</p> : null;
  // A card grows below, where nothing moves away under the reader's hand. In a tall place that would be far from where they look.
  return fit ? <>{page}{lost}</> : <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>{lost}<Trouble plugin={plugin} />{page}</div>;
}
