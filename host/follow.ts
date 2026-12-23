/** Tells the hub about the threads, for server parts that follow them. Only when a plugin asks for them, only when something changed, and at most once a second. */
import { environmentThreadShells } from "~/state/threads";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { getState, subscribe, tellHub, timesReached } from "./hub.ts";
import { followedThreads } from "./threads.ts";

const PAUSE_MS = 1000;

export function followThreads(): () => void {
  let timer: number | undefined, sentAt = 0, sent = "";
  const send = async () => {
    timer = undefined;
    if (!getState().plugins.some((plugin) => plugin.follows)) return;
    const list = followedThreads();
    if (list === null) return soon(PAUSE_MS);
    const threads = JSON.stringify(list), now = `${timesReached()} ${threads}`;
    // A plugin's own status brings us here, too: the same list again would make it answer again, without end.
    if (now === sent) return;
    sentAt = Date.now(); sent = now;
    if (!(await tellHub("/threads", threads)) && sent === now) sent = "";
  };
  const soon = (least = 50) => { timer ??= window.setTimeout(() => void send(), Math.max(least, sentAt + PAUSE_MS - Date.now())); };
  const stops = [appAtomRegistry.subscribe(environmentThreadShells.threadShellsAtom, () => soon(), { immediate: true }), subscribe(() => soon())];
  return () => { clearTimeout(timer); for (const stop of stops) stop(); };
}
