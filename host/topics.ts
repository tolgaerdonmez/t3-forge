/**
 * What server parts tell their plugins' pages. T3 Code's window has one connection to the hub for all of them: a browser
 * gives an address six, so a page that kept one of its own would sooner or later leave none for a press.
 */
import type { ToPlugin } from "../shared/protocol.ts";

type Tell = (message: Extract<ToPlugin, { t3: "topic" }>) => void;
const listeners = new Set<{ readonly id: string; readonly asked: Set<string>; readonly tell: Tell }>();
/** By plugin and topic, for pages that listen later. As text: only the page that wants a value takes it apart. */
const last = new Map<string, Map<string, string>>();

/** The hub begins every connection with the last value of each topic. */
export function followTopics(events: EventSource) {
  events.addEventListener("open", () => last.clear());
  events.addEventListener("forget", ({ data }: MessageEvent<string>) => void last.delete((JSON.parse(data) as { id: string }).id));
  events.addEventListener("topic", ({ data }: MessageEvent<string>) => {
    const end = data.indexOf("\n"), [id, topic] = JSON.parse(data.slice(0, end)) as [string, string], value = data.slice(end + 1), topics = last.get(id) ?? new Map<string, string>();
    last.set(id, topics.set(topic, value));
    for (const one of listeners) if (one.id === id && one.asked.has(topic)) one.tell({ t3: "topic", topic, value });
  });
}

/** For one page or worker of a plugin. Whatever it asks for, it hears this plugin's server part and no other's. */
export function hearTopics(id: string, tell: Tell) {
  const one = { id, asked: new Set<string>(), tell };
  listeners.add(one);
  return {
    listen(topic: string) { one.asked.add(topic); const value = last.get(id)?.get(topic); if (value !== undefined) tell({ t3: "topic", topic, value }); },
    /** It was loaded again and hasn't asked for anything yet. */
    again: () => one.asked.clear(),
    stop: () => void listeners.delete(one),
  };
}
