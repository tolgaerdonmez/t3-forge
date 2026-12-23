/** A plugin's page in a sandboxed frame, and everything it may ask T3 Code for. */
import { useLocation } from "@tanstack/react-router";
import { useLanguage } from "./language.ts";
import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { AppRouter } from "~/router";
import { cleanStatus, type Context, type FromPlugin, type PluginInfo, type ThreadRef, type ToPlugin } from "../shared/protocol.ts";
import { address, getState, openPlugin, update, useHub } from "./hub.ts";
import { useOpenLink } from "./links.ts";
import { usePalette } from "./palette.ts";
import { isThread, listedThreads } from "./threads.ts";

let router: AppRouter | null = null;
export const setRouter = (next: AppRouter) => { router = next; };

/** One entry per call in api/types.d.ts. `use`: what the plugin must have named in "uses". */
const CALLS: Record<string, { readonly use?: string; readonly run: (plugin: PluginInfo, input: never, openLink: (url: unknown) => Promise<void>) => unknown }> = {
  "threads.list": { use: "threads", run: () => listedThreads() },
  "threads.open": {
    use: "open-thread",
    run: async (_plugin, { environmentId, threadId }: ThreadRef) => {
      if (!isThread(environmentId, threadId)) throw new Error("There is no such thread");
      update({ page: null });
      await router?.navigate({ to: "/$environmentId/$threadId", params: { environmentId: environmentId as never, threadId: threadId as never } });
    },
  },
  openLink: { use: "open-link", run: (_plugin, url: unknown, openLink) => openLink(url) },
  open: { run: (plugin, place: "panel" | "page") => openPlugin(plugin.id, place === "page" ? "page" : "panel") },
  status: { run: (plugin, status: unknown) => update({ statuses: { ...getState().statuses, [plugin.id]: cleanStatus(status) } }) },
};

/** The plugin's page stands inside a page of the hub, which keeps it from going anywhere else. */
const pageIn = (frame: HTMLIFrameElement | null): Window | undefined => (frame?.contentWindow?.length ? frame.contentWindow[0] : undefined);

/** What was typed into a plugin's page outlives an edit of that page. */
const drafts = new Map<string, unknown>();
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

export function Frame({ plugin, file, input = null, fit, blend = false }: { plugin: PluginInfo; file: string; input?: unknown; fit?: Fit; blend?: boolean }) {
  const { revision } = useHub(), paletteAt = usePalette(), phone = useMediaQuery("max-sm"), pathname = useLocation({ select: (location) => location.pathname });
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(fit?.first ?? 0);
  const [, environmentId, threadId] = /^\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
  const isOpen = environmentId !== undefined && threadId !== undefined && !["settings", "draft"].includes(environmentId);
  const context: { -readonly [Key in keyof Context]: Context[Key] } = { theme: paletteAt(null), input, thread: isOpen ? { environmentId, threadId: decodeURIComponent(threadId) } : null, language: useLanguage(), phone };
  const openLink = useOpenLink(context.thread), latest = useRef({ plugin, context, openLink });
  useEffect(() => {
    const behind = blend && colorBehind(frame.current);
    // The sidebar has colors of its own, so the palette is read where the page stands.
    const theme = paletteAt(frame.current);
    context.theme = behind ? { ...theme, variables: { ...theme.variables, "--background": behind } } : theme;
    latest.current = { plugin, context, openLink };
    pageIn(frame.current)?.postMessage({ t3: "context", value: context } satisfies ToPlugin, "*");
  });
  const draftKey = JSON.stringify([plugin.id, file, input]);
  useEffect(() => {
    const listen = async (event: MessageEvent<FromPlugin>) => {
      const source = pageIn(frame.current);
      if (!source || event.source !== source || typeof event.data !== "object" || event.data === null) return;
      const message = event.data, answer = (reply: ToPlugin) => source.postMessage(reply, "*");
      if (message.t3 === "ready") answer({ t3: "context", value: latest.current.context, draft: drafts.get(draftKey) });
      if (message.t3 === "draft") drafts.set(draftKey, message.value);
      if (message.t3 === "height" && fit) setHeight(Math.min(fit.most, Math.max(fit.least, Number(message.value) || 0)));
      if (message.t3 !== "call") return;
      try {
        const call = Object.hasOwn(CALLS, message.method) ? CALLS[message.method] : undefined;
        if (!call) throw new Error(`There is no "${message.method}"`);
        if (call.use && !latest.current.plugin.uses.includes(call.use)) throw new Error(`"${message.method}" needs "${call.use}" in the "uses" of plugin.json`);
        answer({ t3: "result", id: message.id, value: await call.run(latest.current.plugin, message.input as never, latest.current.openLink) });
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
      style={{ border: 0, width: "100%", height: fit ? height : "100%", display: "block", colorScheme: "normal" }}
    />
  );
}
