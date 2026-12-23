/** Tells the hub about the threads, for server parts that follow them. Only when a plugin asks for them, and at most once a second. */
import { environmentThreadShells } from "~/state/threads";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { getState, subscribe, tellHub } from "./hub.ts";
import { followedThreads } from "./threads.ts";

const PAUSE_MS = 1000;

export function followThreads(): () => void {
  let timer: number | undefined, sentAt = 0, sent = "", forPlugins: unknown;
  const send = async () => {
    timer = undefined;
    const { plugins } = getState();
    if (!plugins.some((plugin) => plugin.follows)) return;
    const now = JSON.stringify(followedThreads());
    // The hub may be another one than before; it says so by handing over its plugins again.
    if (now === sent && forPlugins === plugins) return;
    sentAt = Date.now(); sent = now; forPlugins = plugins;
    if (!(await tellHub("/threads", now))) sent = "";
  };
  const soon = () => { timer ??= window.setTimeout(() => void send(), Math.max(50, sentAt + PAUSE_MS - Date.now())); };
  const stops = [appAtomRegistry.subscribe(environmentThreadShells.threadShellsAtom, soon, { immediate: true }), subscribe(soon)];
  return () => { clearTimeout(timer); for (const stop of stops) stop(); };
}
