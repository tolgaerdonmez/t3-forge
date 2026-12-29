/** What T3 Code can do with a thread, except with one that a mod's list says stays. */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import { useMemo } from "react";
import type { useThreadActions } from "~/hooks/useThreadActions";
import { threadKey } from "./arrange.ts";
import { itemOf } from "./state.ts";

type Actions = ReturnType<typeof useThreadActions>;
const stays = (ref: ScopedThreadRef) => itemOf(threadKey({ environmentId: ref.environmentId, id: ref.threadId }))?.stays === true;
/** To T3 Code the action was given up: it says nothing, puts back what it had drawn already, and stays at the open thread. */
const givenUp = async () => AsyncResult.failure(Cause.interrupt());

/** Attach point "actions": the shortcut, the menus, a drag and several chosen threads all end in these. */
export function useActions(useT3: () => Actions): Actions {
  const own = useT3();
  return useMemo((): Actions => ({
    ...own,
    settleThread: (ref) => (stays(ref) ? givenUp() : own.settleThread(ref)),
    snoozeThread: (ref, until) => (stays(ref) ? givenUp() : own.snoozeThread(ref, until)),
    archiveThread: (ref, options) => (stays(ref) ? givenUp() : own.archiveThread(ref, options)),
  }), [own]);
}
