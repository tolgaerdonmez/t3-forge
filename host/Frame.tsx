/** A plugin's page in a sandboxed frame, and everything it may ask T3 Code for. */
import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useHtmlRenderTheme } from "~/hooks/useHtmlRenderTheme";
import { useOwnerWindow } from "~/lib/ownerWindow";
import type { AppRouter } from "~/router";
import { useThreadPopoutStore } from "~/threadPopoutStore";
import { cleanStatus, type Context, type FromPlugin, type PluginInfo, type ThreadRef, type ToPlugin } from "../shared/protocol.ts";
import { address, getState, openPlugin, showMain, update, useHub } from "./hub.ts";
import { isThread, listedThreads } from "./threads.ts";

let router: AppRouter | null = null;
export const setRouter = (next: AppRouter) => { router = next; };

/** One entry per call in api/types.d.ts. `use`: what the plugin must have named in "uses". */
const CALLS: Record<string, { readonly use?: string; readonly run: (plugin: PluginInfo, input: never) => unknown }> = {
  "threads.list": { use: "threads", run: () => listedThreads() },
  "threads.open": {
    use: "open-thread",
    run: async (_plugin, { environmentId, threadId }: ThreadRef) => {
      if (!isThread(environmentId, threadId)) throw new Error("There is no such thread");
      update({ page: null });
      await router?.navigate({ to: "/$environmentId/$threadId", params: { environmentId: environmentId as never, threadId: threadId as never } });
    },
  },
  open: { run: (plugin, place: "panel" | "page") => openPlugin(plugin.id, place === "page" ? "page" : "panel") },
  status: { run: (plugin, status: unknown) => update({ statuses: { ...getState().statuses, [plugin.id]: cleanStatus(status) } }) },
};

/** The plugin's page stands inside a page of the hub, which keeps it from going anywhere else. */
const pageIn = (frame: HTMLIFrameElement | null): Window | undefined => (frame?.contentWindow?.length ? frame.contentWindow[0] : undefined);

/** What was typed into a plugin's page outlives an edit of that page. */
const drafts = new Map<string, unknown>();
const CARD_LIMIT = 2000;

export function Frame({ plugin, file, input = null, fit = false }: { plugin: PluginInfo; file: string; input?: unknown; fit?: boolean }) {
  const { revision } = useHub(), theme = useHtmlRenderTheme(), pathname = useLocation({ select: (location) => location.pathname });
  const frame = useRef<HTMLIFrameElement>(null), view = useOwnerWindow();
  const [height, setHeight] = useState(120);
  const [, environmentId, threadId] = /^\/([^/]+)\/([^/]+)$/.exec(pathname) ?? [];
  const isOpen = environmentId !== undefined && threadId !== undefined && !["settings", "draft"].includes(environmentId);
  // The address is the main window's. A thread's own window shows another one.
  const apart = useThreadPopoutStore((store) => store.popouts.find((popout) => popout.window === view)?.threadRef);
  const context: Context = { theme, input, thread: apart ?? (isOpen ? { environmentId, threadId: decodeURIComponent(threadId) } : null) };
  const latest = useRef({ plugin, context });
  useEffect(() => {
    latest.current = { plugin, context };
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
      if (message.t3 === "height" && fit) setHeight(Math.min(CARD_LIMIT, Math.max(40, Number(message.value) || 0)));
      if (message.t3 !== "call") return;
      try {
        const call = Object.hasOwn(CALLS, message.method) ? CALLS[message.method] : undefined;
        if (!call) throw new Error(`There is no "${message.method}"`);
        if (call.use && !latest.current.plugin.uses.includes(call.use)) throw new Error(`"${message.method}" needs "${call.use}" in the "uses" of plugin.json`);
        if (message.method === "open" || message.method === "threads.open") showMain(view);
        answer({ t3: "result", id: message.id, value: await call.run(latest.current.plugin, message.input as never) });
      } catch (error) {
        answer({ t3: "result", id: message.id, error: error instanceof Error ? error.message : String(error) });
      }
    };
    // T3 Code draws a thread's own window from here, but what happens in it is told there.
    view.addEventListener("message", listen);
    return () => view.removeEventListener("message", listen);
  }, [draftKey, fit, view]);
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
