/** Opens a web address for a plugin: in T3 Code's own browser beside the open thread, or in the system's where T3 Code has none. */
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { canOpenLinksInApp, isWebUrl } from "~/browser/browserLinkTarget";
import { openUrlInPreview } from "~/browser/openFileInPreview";
import { useOpenInSystemBrowser } from "~/browser/useOpenInSystemBrowser";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";
import type { ThreadRef } from "../shared/protocol.ts";
import { update } from "./hub.ts";

const LIMIT = 4000;
export function useOpenLink(thread: ThreadRef | null): (url: unknown) => Promise<void> {
  const beside = thread as ScopedThreadRef | null, openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false }), openOutside = useOpenInSystemBrowser(beside?.environmentId ?? null), pressedIn = useOwnerWindow();
  return async (url) => {
    if (typeof url !== "string" || url.length > LIMIT || !isWebUrl(url)) throw new Error("Only addresses that start with http:// or https:// can be opened");
    // An address can carry data away, so a plugin opens none by itself. A press counts in the window it happened in.
    if (!pressedIn.navigator.userActivation.isActive) throw new Error("An address opens only after the reader pressed something");
    if (beside && canOpenLinksInApp(beside)) {
      const result = await openUrlInPreview({ threadRef: beside, url, openPreview });
      // It is beside the chat, so what covers the two makes way.
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) return update({ page: null, modal: null });
      console.error("[plugins] T3 Code's browser didn't open", result.cause);
    }
    await openOutside(url);
  };
}
