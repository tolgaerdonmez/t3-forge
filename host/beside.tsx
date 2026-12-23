/** Beside a thread's latest answer: a small drawing of a plugin. It moves on when the next answer comes; the text never does. */
import { type ComponentProps, type ComponentType, createContext, use, useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type { ThreadTimeline } from "~/components/chat/ThreadTimeline";
import type { AssistantTimelineRow } from "~/components/chat/TimelineAssistantRows";
import { useQuietThreadShell, useTimelineVisibleTurnItems } from "~/state/entities";
import { BESIDE, type PluginInfo, type ThreadInfo } from "../shared/protocol.ts";
import { address, getState, useHub } from "./hub.ts";
import { useLanguage } from "./language.ts";
import { readAnswer } from "./list/arrange.ts";
import { Markup } from "./list/Markup.tsx";
import { infoOf } from "./threads.ts";
import { PluginWorker, usePluginStyles } from "./Worker.tsx";

/** By plugin, then by thread. A closed thread keeps its drawing, so it stands there at once when the thread opens again. */
const drawn = new Map<string, Map<string, string>>(), styles = new Map<string, string>();
/** The threads whose chats are open, and the item of each one's latest answer. */
const open = new Map<object, ThreadInfo>(), latest = new Map<string, string | undefined>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
const tell = () => { for (const listener of listeners) listener(); };

/** Which plugin stands in this thread: the first by name that has something to draw. */
const artistOf = (thread: string | null) => (thread === null ? undefined : getState().plugins.find(({ id, places }) => places.beside !== undefined && drawn.get(id)?.has(thread))?.id);
const useArtist = (thread: string | null) => useSyncExternalStore(subscribe, () => artistOf(thread));

export function BesidePlugins() {
  const { plugins, revision } = useHub();
  return plugins.filter((plugin) => plugin.places.beside !== undefined).map((plugin) => <Runner key={`${plugin.id}:${revision[plugin.id] ?? 0}`} plugin={plugin} />);
}
function Runner({ plugin }: { plugin: PluginInfo }) {
  const language = useLanguage(), { id } = plugin;
  usePluginStyles(plugin, "beside", (css) => { styles.set(id, css); tell(); });
  useEffect(() => () => { drawn.delete(id); tell(); }, [id]);
  return (
    <PluginWorker
      plugin={plugin} place="beside" pause={0} watch={subscribe}
      data={() => ({ threads: [...new Map([...open.values()].map((thread) => [thread.id, thread])).values()], view: {}, language })}
      onAnswer={(value, asked) => {
        const { items } = readAnswer(value, asked), before = drawn.get(id) ?? new Map<string, string>(), next = new Map(before);
        for (const thread of asked) { const html = items.get(thread)?.html; if (html) next.set(thread, html); else next.delete(thread); }
        if (next.size === before.size && [...next].every(([thread, html]) => before.get(thread) === html)) return;
        drawn.set(id, next);
        tell();
      }}
      onFail={(message) => {
        drawn.delete(id);
        tell();
        // The list says so above itself; this place has no room for it, so the plugin's ⚠ does.
        void fetch(address(plugin, "@error"), { method: "POST", body: JSON.stringify({ message, since: Date.now() }) }).catch(() => {});
      }}
    />
  );
}

const Thread = createContext<string | null>(null);
type ChatProps = ComponentProps<typeof ThreadTimeline>;
export function Chat({ T3, props }: { T3: ComponentType<ChatProps>; props: ChatProps }) {
  const { plugins } = useHub(), asked = plugins.some((plugin) => plugin.places.beside !== undefined), id = props.activeThreadKey, artist = useArtist(id);
  return (
    <Thread value={id}>
      {asked && props.threadDetailRef ? <Watch thread={props.threadDetailRef} /> : null}
      {/* Every line of such a chat makes room, not only the answer with the drawing: so no text moves when the next answer comes. A wide HTML preview measures its own way. */}
      {artist === undefined ? null : <style>{`[data-plugin-beside="${CSS.escape(artist)}"] [data-timeline-root]:not(:has(> [data-timeline-row-kind="html-render"])) { padding-inline-start: ${BESIDE.width}px; }`}</style>}
      <div data-plugin-beside={artist} style={{ display: "contents" }}><T3 {...props} /></div>
    </Thread>
  );
}
function Watch({ thread }: { thread: NonNullable<ChatProps["threadDetailRef"]> }) {
  const shell = useQuietThreadShell(thread), items = useTimelineVisibleTurnItems(thread), info = shell && infoOf(shell), id = info?.id, text = JSON.stringify(info);
  useEffect(() => {
    if (text === "null") return;
    const mine = {};
    open.set(mine, JSON.parse(text) as ThreadInfo);
    tell();
    return () => { open.delete(mine); tell(); };
  }, [text]);
  // An answer is there once it has a word in it.
  const last = items.findLast(({ item }) => item.type === "assistant_message" && item.text.trim() !== "")?.item.id;
  useLayoutEffect(() => { if (id !== undefined && latest.get(id) !== last) { latest.set(id, last); tell(); } }, [id, last]);
  return null;
}

type AnswerProps = ComponentProps<typeof AssistantTimelineRow>;
export function Answer({ T3, props }: { T3: ComponentType<AnswerProps>; props: AnswerProps }) {
  const thread = use(Thread), item = props.row.projectedItem?.item.id, isLatest = useSyncExternalStore(subscribe, () => thread !== null && item !== undefined && latest.get(thread) === item);
  return <>{isLatest ? <Drawing thread={thread!} /> : null}<T3 {...props} /></>;
}
function Drawing({ thread }: { thread: string }) {
  const artist = useArtist(thread), html = useSyncExternalStore(subscribe, () => (artist === undefined ? undefined : drawn.get(artist)?.get(thread))), css = useSyncExternalStore(subscribe, () => styles.get(artist ?? ""));
  if (artist === undefined || html === undefined || css === undefined) return null;
  // Out of the flow, so it takes no height, and without a place of its own, so it stands where the answer starts.
  return <div data-plugin-drawing={artist} aria-hidden style={{ position: "absolute", marginInlineStart: -BESIDE.width, width: BESIDE.width, maxHeight: BESIDE.height, overflow: "hidden", userSelect: "none" }}><Markup html={html} css={css} /></div>;
}
