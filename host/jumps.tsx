/** Number jumps and their hints: where the list mod's jumps lead, and what the rows show while the modifier is held. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { AppRouter } from "~/router";
import { threadShortcutContext, useThreadJumpHintsVisible } from "~/components/Sidebar.logic";
import { resolveShortcutCommand, shortcutLabelForCommand, threadJumpCommandForIndex, threadJumpIndexFromCommand } from "~/keybindings";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { isCommandPaletteOpen } from "~/commandPaletteBus";
import { isModelPickerOpen } from "~/modelPickerVisibility";
import { blockConfirmationShortcut, isInsideKeybindingCapture } from "~/shortcuts/dispatcher";
import { openThreadRef } from "./Frame.tsx";
import { jumpsNow, useList } from "./list/state.ts";
import { threadRefOf } from "./threads.ts";

const NONE: readonly (string | null)[] = Array.from({ length: 9 }, () => null);
interface Hints { readonly shown: boolean; readonly labels: readonly (string | null)[] }
let hints: Hints = { shown: false, labels: NONE };
const listeners = new Set<() => void>();
function setHints(shown: boolean, labels: readonly (string | null)[]) {
  if (hints.shown === shown && hints.labels === labels) return;
  hints = { shown, labels };
  for (const listener of listeners) listener();
}
const subscribeHints = (listener: () => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
const readHints = () => hints;
const keybindingsNow = () => appAtomRegistry.get(primaryServerKeybindingsAtom);
const subscribeKeybindings = (listener: () => void) => appAtomRegistry.subscribe(primaryServerKeybindingsAtom, () => listener());

/** T3 Code's thread at this address, or null where there is none (settings, a draft). */
function routeRefOf(pathname: string): ScopedThreadRef | null {
  const match = /^\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  if (!match) return null;
  const environmentId = decodeURIComponent(match[1]!), threadId = decodeURIComponent(match[2]!);
  return environmentId === "settings" || environmentId === "draft" ? null : ({ environmentId, threadId } as ScopedThreadRef);
}

/** Calls an open thread, closes a mod's page over it, and keeps T3 Code's checks and bindings. */
function jumpTo(router: AppRouter, event: KeyboardEvent): boolean {
  const jumps = jumpsNow();
  if (jumps.length === 0 || event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen() || isInsideKeybindingCapture(event.target)) return false;
  const command = resolveShortcutCommand(event, keybindingsNow(), {
    platform: navigator.platform,
    matchCommand: (candidate) => threadJumpIndexFromCommand(candidate) !== null,
    readContext: () => threadShortcutContext(routeRefOf(router.history.location.pathname)),
  });
  const index = threadJumpIndexFromCommand(command ?? "");
  if (index === null) return false;
  if (blockConfirmationShortcut(event)) return true;
  const targetId = jumps[index], target = targetId === undefined ? null : threadRefOf(targetId);
  if (!target) return false;
  event.preventDefault();
  event.stopPropagation();
  void openThreadRef(target).catch((error) => console.error("[mods] could not jump to a thread", error));
  return true;
}

/** Mounted once at the root: listens for thread jumps and keeps the hint labels T3 Code's rows show. */
export function JumpHints({ router }: { router: AppRouter }) {
  const keybindings = useSyncExternalStore(subscribeKeybindings, keybindingsNow);
  const subscribePath = useCallback((listener: () => void) => router.history.subscribe(() => listener()), [router]);
  const pathname = useSyncExternalStore(subscribePath, () => router.history.location.pathname);
  const route = useMemo(() => routeRefOf(pathname), [pathname]);
  const shown = useThreadJumpHintsVisible(keybindings, route);
  const labels = useMemo(() => Array.from({ length: 9 }, (_, index) => shortcutLabelForCommand(keybindings, threadJumpCommandForIndex(index))), [keybindings]);
  useLayoutEffect(() => { setHints(shown, labels); }, [shown, labels]);
  useEffect(() => () => { setHints(false, NONE); }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { jumpTo(router, event); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router]);
  return null;
}

/** What a row should show for `jumpIndex`: `own` when the mod names no jumps, else its own label or none. */
export interface JumpOverride { readonly labels: readonly (string | null)[] | null; readonly index: ReadonlyMap<string, number> }
export function useJumpOverride(): JumpOverride | null {
  const { jumps } = useList(), current = useSyncExternalStore(subscribeHints, readHints);
  return useMemo(() => (jumps.length === 0 ? null : { labels: current.shown ? current.labels : null, index: new Map(jumps.map((id, at) => [id, at])) }), [jumps, current]);
}
export const jumpLabelFor = (jump: JumpOverride | null, id: string, own: string | null): string | null => {
  if (jump === null) return own;
  const at = jump.labels === null ? undefined : jump.index.get(id);
  return at === undefined ? null : (jump.labels![at] ?? null);
};
