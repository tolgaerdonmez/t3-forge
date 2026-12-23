/** A plugin's page in a sandboxed frame, and everything it may ask T3 Code for. */
import { useLocation } from "@tanstack/react-router";
import { useLanguage } from "./language.ts";
import { useEffect, useRef, useState } from "react";
import { useHtmlRenderTheme } from "~/hooks/useHtmlRenderTheme";
import type { AppRouter } from "~/router";
import { cleanPictures, cleanStatus, type Context, type FromPlugin, OPEN_PLACES, type OpenPlace, type PluginInfo, type ThreadRef, type ToPlugin } from "../shared/protocol.ts";
import { address, getState, update, useHub } from "./hub.ts";
import { closePlugin, openPlugin } from "./tabs.ts";
import { isThread, listedThreads } from "./threads.ts";

let router: AppRouter | null = null;
export const setRouter = (next: AppRouter) => { router = next; };

/** One entry per call in api/types.d.ts. `use`: what the plugin must have named in "uses". */
const CALLS: Record<string, { readonly use?: string; readonly run: (plugin: PluginInfo, input: never, place: { readonly close?: (() => void) | undefined; readonly focus: () => void; readonly from?: ThreadRef | null | undefined }) => unknown }> = {
  "threads.list": { use: "threads", run: () => listedThreads() },
  "threads.open": {
    use: "open-thread",
    run: async (_plugin, { environmentId, threadId }: ThreadRef) => {
      if (!isThread(environmentId, threadId)) throw new Error("There is no such thread");
      update({ page: null, modal: null });
      await router?.navigate({ to: "/$environmentId/$threadId", params: { environmentId: environmentId as never, threadId: threadId as never } });
    },
  },
  // From a line above a writing box it opens for that thread.
  open: { run: (plugin, place: OpenPlace, { from }) => openPlugin(plugin.id, OPEN_PLACES.includes(place) ? place : "panel", from) },
  // From the window in the middle, that one; what is behind it stays.
  close: { run: (plugin, _input, { close }) => (close ? close() : closePlugin(plugin.id)) },
  pictures: { run: (_plugin, input: unknown, { focus }) => { const { pictures, index } = cleanPictures(input); update({ pictures: { images: pictures, index, back: focus } }); } },
  status: { run: (plugin, status: unknown) => update({ statuses: { ...getState().statuses, [plugin.id]: cleanStatus(status) } }) },
};

/** The plugin's page stands inside a page of the hub, which keeps it from going anywhere else. */
const pageIn = (frame: HTMLIFrameElement | null): Window | undefined => (frame?.contentWindow?.length ? frame.contentWindow[0] : undefined);

/** Hands the keys to the plugin's page in there. */
export const focusPage = (inside: Element | null) => pageIn(inside?.querySelector<HTMLIFrameElement>("[data-plugin-frame]") ?? null)?.postMessage({ t3: "focus" } satisfies ToPlugin, "*");

/** What was typed into a plugin's page outlives an edit of that page. */
const drafts = new Map<string, unknown>();
const CARD_LIMIT = 2000;

export function Frame({ plugin, file, input = null, fit = false, limit = CARD_LIMIT, from, onEscape }: { plugin: PluginInfo; file: string; input?: unknown; fit?: boolean; limit?: number; from?: ThreadRef | null; onEscape?: () => void }) {
  const { revision, opened } = useHub(), theme = useHtmlRenderTheme(), pathname = useLocation({ select: (location) => location.pathname });
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);
  const [, environmentId, threadId] = /^\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
  const isOpen = environmentId !== undefined && threadId !== undefined && !["settings", "draft"].includes(environmentId);
  const context: Context = { theme, input, thread: isOpen ? { environmentId, threadId: decodeURIComponent(threadId) } : null, opened: from !== undefined ? { thread: from, count: 1 } : fit ? null : (opened[plugin.id] ?? null), language: useLanguage() };
  const latest = useRef({ plugin, context, onEscape, from });
  useEffect(() => {
    latest.current = { plugin, context, onEscape, from };
    pageIn(frame.current)?.postMessage({ t3: "context", value: context } satisfies ToPlugin, "*");
  });
  const draftKey = JSON.stringify([plugin.id, file, input]);
  useEffect(() => {
    const listen = async (event: MessageEvent<FromPlugin>) => {
      const source = pageIn(frame.current);
      if (!source || event.source !== source || typeof event.data !== "object" || event.data === null) return;
      const message = event.data, answer = (reply: ToPlugin) => source.postMessage(reply, "*");
      if (message.t3 === "ready") answer({ t3: "context", value: latest.current.context, draft: drafts.get(draftKey), focus: latest.current.onEscape !== undefined });
      if (message.t3 === "escape") latest.current.onEscape?.();
      if (message.t3 === "draft") drafts.set(draftKey, message.value);
      if (message.t3 === "height" && fit) setHeight(Math.min(CARD_LIMIT, Math.max(40, Number(message.value) || 0)));
      if (message.t3 !== "call") return;
      try {
        const call = Object.hasOwn(CALLS, message.method) ? CALLS[message.method] : undefined;
        if (!call) throw new Error(`There is no "${message.method}"`);
        if (call.use && !latest.current.plugin.uses.includes(call.use)) throw new Error(`"${message.method}" needs "${call.use}" in the "uses" of plugin.json`);
        answer({ t3: "result", id: message.id, value: await call.run(latest.current.plugin, message.input as never, { close: latest.current.onEscape ?? (fit ? () => {} : undefined), focus: () => answer({ t3: "focus" }), from: latest.current.from }) });
      } catch (error) {
        answer({ t3: "result", id: message.id, error: error instanceof Error ? error.message : String(error) });
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [draftKey, fit]);
  return (
    <iframe
      key={revision[plugin.id] ?? 0}
      ref={frame}
      data-plugin-frame={plugin.id}
      title={plugin.title}
      sandbox="allow-scripts allow-forms"
      src={address(plugin, `@frame?file=${encodeURIComponent(file)}`)}
      style={{ border: 0, width: "100%", height: fit ? Math.min(limit, height) : "100%", display: "block", colorScheme: "normal" }}
    />
  );
}
