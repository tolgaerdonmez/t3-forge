/** A mod's file that only answers: it runs in a worker, hears about threads, and says what to draw. */
import { useEffect, useRef, useState } from "react";
import type { FromMod, ModInfo, ToMod } from "../shared/protocol.ts";
import { address } from "./hub.ts";
import { hearTopics } from "./topics.ts";

export type Told = Extract<ToMod, { t3: "threads" }>["value"];
const ANSWER_LIMIT_MS = 3000;

/** `watch`: calls back when `data` may have changed; at most one question per `pause` milliseconds. `known`: the threads the answer is about. */
export function ModWorker({ mod, place, data, watch, pause, onAnswer, onFail, connect }: {
  mod: ModInfo; place: "list" | "beside"; data: () => Told; watch: (changed: () => void) => () => void; pause: number;
  onAnswer: (value: unknown, known: ReadonlySet<string>, view: unknown) => void; onFail: (error: string) => void;
  /** Gets a way to tell the worker something, and gives back what ends it. */
  connect?: (tell: (message: ToMod) => void) => () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null), latest = useRef({ data, watch, onAnswer, onFail }), ask = useRef(() => {});
  const [failed, setFailed] = useState(false);
  useEffect(() => { latest.current = { data, watch, onAnswer, onFail }; ask.current(); });
  useEffect(() => {
    let sent = "", known: ReadonlySet<string> = new Set(), late: ReturnType<typeof setTimeout> | undefined, soon: ReturnType<typeof setTimeout> | undefined, ready = false;
    const fail = (error: string) => {
      console.error(`[mods] ${mod.id}: ${error}`);
      latest.current.onFail(error);
      setFailed(true);
    };
    const send = () => {
      if (!ready) return;
      const told = latest.current.data(), value = JSON.stringify(told);
      if (value === sent) return;
      sent = value;
      known = new Set(told.threads.map((thread) => thread.id));
      frame.current?.contentWindow?.postMessage({ t3: "threads", value: JSON.parse(value) } satisfies ToMod, "*");
      late ??= setTimeout(() => fail(`no answer in ${ANSWER_LIMIT_MS / 1000} seconds`), ANSWER_LIMIT_MS);
    };
    ask.current = send;
    const topics = hearTopics(mod.id, (message) => frame.current?.contentWindow?.postMessage(message, "*"));
    const stopWatching = latest.current.watch(() => { soon ??= setTimeout(() => { soon = undefined; send(); }, pause); });
    const end = connect?.((message) => frame.current?.contentWindow?.postMessage(message, "*"));
    const listen = (event: MessageEvent<FromMod>) => {
      if (!frame.current || event.source !== frame.current.contentWindow || typeof event.data !== "object") return;
      if (event.data.t3 === "ready") { ready = true; send(); }
      if (event.data.t3 === "listen") topics.listen(event.data.topic);
      if (event.data.t3 !== "list") return;
      clearTimeout(late); late = undefined;
      if (event.data.error !== undefined) fail(event.data.error);
      else latest.current.onAnswer(event.data.value, known, event.data.view);
    };
    window.addEventListener("message", listen);
    return () => { end?.(); stopWatching(); topics.stop(); clearTimeout(soon); clearTimeout(late); window.removeEventListener("message", listen); };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [mod.id, pause]);
  return failed ? null : <iframe ref={frame} hidden {...{ [`data-mod-${place}`]: mod.id }} title={`${mod.title}, ${place}`} sandbox="allow-scripts" src={address(mod, `@list.html?file=${encodeURIComponent(mod.places[place]!)}&place=${place}`)} />;
}

/** The styles beside a mod's file: a .css file with its name. */
export function useModStyles({ base, places }: ModInfo, place: "list" | "beside", onStyles: (css: string) => void) {
  const file = places[place]!;
  useEffect(() => {
    void fetch(address({ base } as ModInfo, file.replace(/\.js$/, ".css"))).then(async (response) => onStyles(response.ok ? await response.text() : "")).catch(() => {});
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [base, file]);
}
