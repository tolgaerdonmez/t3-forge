/** Beside a thread's latest answer: a small drawing of a plugin. While the next answer has no word yet it stands at the line that says so, then beside that answer. The text never moves. */
import { type ComponentProps, type ComponentType, createContext, use, useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type { ThreadTimeline } from "~/components/chat/ThreadTimeline";
import type { AssistantTimelineRow } from "~/components/chat/TimelineAssistantRows";
import type { WorkingTimelineRow } from "~/components/chat/TimelineWorkGroupRows";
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
/** The threads whose chats are open, the item of each one's latest answer, and those that work on the next one, with the line "Working for …" in sight. */
const open = new Map<object, ThreadInfo>(), latest = new Map<string, string | undefined>(), waiting = new Set<string>(), working = new Map<string, number>();
const isAtWork = (thread: string) => waiting.has(thread) && working.has(thread);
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
      {artist === undefined ? null : <style>{`[data-plugin-room="${CSS.escape(artist)}"] [data-timeline-root]:not(:has(> [data-timeline-row-kind="html-render"])) { padding-inline-start: ${BESIDE.width}px; }`}</style>}
      <div data-plugin-room={artist} style={{ display: "contents" }}><T3 {...props} /></div>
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
  const at = items.findLastIndex(({ item }) => item.type === "assistant_message" && item.text.trim() !== ""), last = items[at]?.item.id;
  // A message sent into a turn that has its first words already starts no other one.
  const isNext = items.slice(at + 1).some(({ item }) => item.runId !== null && item.runId !== items[at]?.item.runId);
  useLayoutEffect(() => {
    if (id === undefined || (latest.get(id) === last && waiting.has(id) === isNext)) return;
    latest.set(id, last);
    if (isNext) waiting.add(id); else waiting.delete(id);
    tell();
  }, [id, last, isNext]);
  return null;
}

type AnswerProps = ComponentProps<typeof AssistantTimelineRow>;
export function Answer({ T3, props }: { T3: ComponentType<AnswerProps>; props: AnswerProps }) {
  const thread = use(Thread), item = props.row.projectedItem?.item.id, isLatest = useSyncExternalStore(subscribe, () => thread !== null && item !== undefined && latest.get(thread) === item && !isAtWork(thread));
  return <>{isLatest ? <Drawing thread={thread!} /> : null}<T3 {...props} /></>;
}
type WorkingProps = ComponentProps<typeof WorkingTimelineRow>;
export function Working({ T3, props }: { T3: ComponentType<WorkingProps>; props: WorkingProps }) {
  const thread = use(Thread), isHere = useSyncExternalStore(subscribe, () => thread !== null && isAtWork(thread));
  useLayoutEffect(() => {
    if (thread === null) return;
    const count = (by: number) => { const now = (working.get(thread) ?? 0) + by; if (now > 0) working.set(thread, now); else working.delete(thread); tell(); };
    count(1);
    return () => count(-1);
  }, [thread]);
  return <>{isHere ? <Drawing thread={thread!} /> : null}<T3 {...props} /></>;
}
function Drawing({ thread }: { thread: string }) {
  const artist = useArtist(thread), html = useSyncExternalStore(subscribe, () => (artist === undefined ? undefined : drawn.get(artist)?.get(thread))), css = useSyncExternalStore(subscribe, () => styles.get(artist ?? ""));
  if (artist === undefined || html === undefined || css === undefined) return null;
  // Out of the flow, so it takes no height, and without a place of its own, so it stands where the answer starts.
  return <div data-plugin-drawing={artist} aria-hidden style={{ position: "absolute", marginInlineStart: -BESIDE.width, width: BESIDE.width, maxHeight: BESIDE.height, overflow: "hidden", userSelect: "none" }}><Markup html={html} css={css} /></div>;
}
