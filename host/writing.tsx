/**
 * While a plugin's line is unfolded it may have the writing box below it, as T3 Code's own question has it: the box says that an answer
 * goes in, Send answers, "Previous" goes back. T3 Code does the rest by itself: the message begun there before waits in its draft and comes back.
 *
 * A plugin never sees the box. What is written stays here until the reader sends it, and only what they send goes to the page.
 */
import { type ComponentProps, type ComponentType, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { toastManager } from "~/components/ui/toast";
import type { ChatComposer } from "~/components/chat/ChatComposer";
import type { usePendingUserInputDraft } from "~/components/chat/usePendingThreadRequests";
import type { Question, ThreadRef, ToPlugin } from "../shared/protocol.ts";
import { isQuiet, useHub } from "./hub.ts";
import { useLanguage } from "./language.ts";
import { wordsIn } from "./words.ts";

type Props = ComponentProps<typeof ChatComposer>;
type Pending = Props["pendingUserInputs"][number];

/** A plugin's page that asked for the box. */
interface Holder { readonly plugin: string; readonly title: string; readonly thread: ThreadRef; readonly post: (message: ToPlugin) => void; readonly question: Question; readonly isSending: boolean; /** Its page starts again. */ readonly isAway?: boolean; /** What the page was told last. */ readonly told: boolean | null }
/** `texts`: what stands in the box for a question and isn't sent. It outlives the line, not the window. Never changed in place: the React Compiler wouldn't see it. */
interface Writing { readonly holder: Holder | null; readonly texts: Readonly<Record<string, string>> }
let now: Writing = { holder: null, texts: {} }, counts = 0;
const keyOf = ({ plugin, thread, question }: Holder) => JSON.stringify([plugin, thread.environmentId, thread.threadId, question.key]);
const listeners = new Set<() => void>();
const set = (patch: Partial<Writing>) => { now = { ...now, ...patch }; for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
const useWriting = () => useSyncExternalStore(subscribe, () => now);
/** Its words, or none. */
function setText(key: string, text: string) { const { [key]: _before, ...texts } = now.texts; set({ texts: text === "" ? texts : { ...texts, [key]: text } }); }
/** The box on the screen, for a page that wants the reader to write there. */
let box: { readonly focus: () => void; readonly send: () => void } | null = null;
const sent = new Map<number, (error?: string) => void>();
const SEND_MS = 35_000;
/** A page that starts again asks again within this. Until then the box stays the question's, or the rest of a sentence would go to the agent. */
const AWAY_MS = 4000;

/** For one page in a line. Its box is given back when the page goes, whatever it says. */
export function writerFor(plugin: string, title: string, thread: ThreadRef, post: (message: ToPlugin) => void) {
  const mine = () => (now.holder?.post === post ? now.holder : null);
  return {
    take(question: Question | null) {
      const held = mine();
      if (question !== null) set({ holder: { plugin, title, thread, post, question, isSending: held?.isSending ?? false, told: held?.told ?? null } });
      else if (held) set({ holder: null });
    },
    focus() { if (mine()?.told) box?.focus(); },
    /** Enter in the plugin's page. With words in the box the reader sends them there, where they see them. */
    send() { const held = mine(); if (held?.told) { if (held.question.ready && !now.texts[keyOf(held)]?.trim()) box?.send(); else box?.focus(); } },
    done(id: unknown, error?: unknown) { sent.get(Number(id))?.(typeof error === "string" ? error : undefined); },
    stop() {
      const held = mine();
      if (!held) return;
      set({ holder: { ...held, isAway: true } });
      setTimeout(() => { if (now.holder?.post === post) set({ holder: null }); }, AWAY_MS);
    },
  };
}
export type Writer = ReturnType<typeof writerFor>;

/** The page answers once its own work is done; until then T3 Code's button waits, as for its own questions. */
function send() {
  const from = now.holder;
  if (!from || from.isSending || from.isAway) return;
  const key = keyOf(from), text = now.texts[key] ?? "", id = ++counts;
  if (!text.trim() && !from.question.ready) return;
  const end = (error?: string) => {
    if (!sent.delete(id)) return;
    clearTimeout(timer);
    // Not taken: the words stay in the box, and the page says why.
    if (error === undefined && now.texts[key] === text) setText(key, "");
    if (now.holder?.post === from.post) set({ holder: { ...now.holder, isSending: false } });
  };
  const timer = setTimeout(() => end("No answer"), SEND_MS);
  sent.set(id, end);
  set({ holder: { ...from, isSending: true } });
  from.post({ t3: "written", id, key: from.question.key, text });
}

const REQUEST = "plugin:";
/** T3 Code's own panel would ask the question again, above the plugin's. It stays, unseen: it hears ⌥1 to ⌥9 in the box. */
const STYLE = `
[data-chat-composer-form]:has([data-plugin-asks]) [data-slot=composer-banner-attachment]:has(> [data-chat-composer-top-drawer]) { display: none; }
[data-slot=composer-banner-attachment]:has(> [data-slot=composer-banner] [data-plugin-asks]) { margin-bottom: 0 !important; }`;

export function Composer({ T3, props }: { T3: ComponentType<Props>; props: Props }) {
  const { holder: from } = useWriting(), { unfolded } = useHub(), words = wordsIn(useLanguage());
  const isHere = from !== null && unfolded?.id === from.plugin && unfolded.threadId === from.thread.threadId && props.activeThreadId === from.thread.threadId && props.environmentId === from.thread.environmentId;
  // T3 Code's own question and approval go first, and so does a message that is being changed.
  const isFree = props.pendingUserInputs.length === 0 && props.pendingApprovals.length === 0 && props.activePendingApproval === null && props.editingQueuedAttachments === null;
  // The pointer alone opens a line, and one may show itself, but neither takes the box.
  const asks = isHere && isFree && !isQuiet(unfolded!) ? from : null;
  useLayoutEffect(() => {
    if (!isHere || from!.isAway || isQuiet(unfolded!) || from!.told === isFree) return;
    from!.post({ t3: "writing", has: isFree });
    set({ holder: { ...from!, told: isFree } });
  });
  useLayoutEffect(() => {
    if (!asks) return;
    const mine = { focus: () => props.composerRef.current?.focusAtEnd(), send };
    box = mine;
    return () => { if (box === mine) box = null; };
  });
  const question = asks?.question, id = asks && `${REQUEST}${keyOf(asks)}`, title = asks?.title ?? "", options = question?.options ?? 0, createdAt = useMemo(() => new Date().toISOString(), [id]);
  const pending = useMemo((): Pending[] => (id === null ? [] : [{
    requestId: id as Pending["requestId"], createdAt, responseCapability: "live", dismissible: false,
    questions: [{ id, header: title, question: title, multiSelect: false, options: Array.from({ length: options }, (_, i) => ({ label: String(i + 1), value: String(i + 1), description: String(i + 1) })) }],
  } as unknown as Pending]), [id, title, options, createdAt]);
  if (!asks || !question || !id) return <T3 {...props} />;
  return (
    <T3
      {...props}
      pendingUserInputs={pending}
      activePendingIsResponding={asks.isSending}
      respondingRequestIds={asks.isSending ? [pending[0]!.requestId] : []}
      supportsQuestionAttachments={false}
      onSend={(...input) => {
        // While the reader types, T3 Code holds a new question back for a moment. What they send then is still for their agent.
        if (props.composerRef.current?.getSendContext().answeringPendingUserInput !== true) return props.onSend(...input);
        input[0]?.preventDefault();
        // T3 Code takes this one out of its own questions, too, but only it knows whether a side chat can start.
        if (/^\/side(\s|$)/.test((now.texts[keyOf(asks)] ?? "").trim())) { toastManager.add({ type: "info", title: words.side }); return; }
        send();
      }}
      onSelectActivePendingUserInputOption={(_question, value) => { asks.post({ t3: "choose", key: question.key, index: Number(value) - 1 }); return true; }}
      // T3 Code goes on by itself after a choice. Ours are sent by the reader.
      onAdvanceActivePendingUserInput={() => {}}
      onPreviousActivePendingUserInputQuestion={() => asks.post({ t3: "back" })}
      onChangeActivePendingUserInputCustomAnswer={(_question, value) => setText(keyOf(asks), value)}
    />
  );
}
/** So that T3 Code's own questions aren't drawn again for ours. */
const NOTHING: Writing = { holder: null, texts: {} };
/** T3 Code asks here what stands in the box and whether it can be sent. For its own questions the answer is its own. */
export function useAnswer(/** Named like a hook, or the React Compiler would keep its first result. */ useTheirs: typeof usePendingUserInputDraft, scope: Parameters<typeof usePendingUserInputDraft>[0]): ReturnType<typeof usePendingUserInputDraft> {
  const theirs = useTheirs(scope), request = scope.activePendingUserInput, active = request?.questions[0], isOurs = request?.requestId.startsWith(REQUEST) === true;
  const { holder, texts } = useSyncExternalStore(subscribe, () => (isOurs ? now : NOTHING));
  if (!isOurs || !active || !holder || `${REQUEST}${keyOf(holder)}` !== request.requestId) return theirs;
  const { question } = holder, text = texts[keyOf(holder)] ?? "", isComplete = !holder.isAway && (question.ready || text.trim() !== ""), activeDraft = { customAnswer: text };
  return {
    ...theirs,
    activePendingDraftAnswers: { [active.id]: activeDraft }, activePendingResolvedAnswers: isComplete ? { [active.id]: text } : null, activePendingQuestionIndex: 0,
    activePendingProgress: { questionIndex: question.back ? 1 : 0, activeQuestion: active, activeDraft, selectedOptionValues: [], customAnswer: text, resolvedAnswer: isComplete ? text : null, usingCustomAnswer: text.trim() !== "", answeredQuestionCount: isComplete ? 1 : 0, isLastQuestion: true, isComplete, canAdvance: isComplete },
  };
}
/** Beside the page that has the box, for the style above. */
export function Asking({ plugin, thread }: { plugin: string; thread: ThreadRef }) {
  const { holder } = useWriting();
  return holder?.plugin === plugin && holder.thread.threadId === thread.threadId && holder.told ? <><style>{STYLE}</style><span data-plugin-asks="" hidden /></> : null;
}
/** "2/3" in the line, where T3 Code's question has it. */
export function useCount(plugin: string): string | null {
  const { holder } = useWriting();
  return holder?.plugin === plugin && holder.question.steps > 1 ? `${holder.question.step}/${holder.question.steps}` : null;
}
