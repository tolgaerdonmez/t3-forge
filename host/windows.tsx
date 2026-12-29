/** What a mod's tab in the right panel shows, and the window in the middle. */
import { useParams } from "@tanstack/react-router";
import { createContext, use, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExpandedImageDialog } from "~/components/chat/ExpandedImageDialog";
import { Dialog, DialogPopup } from "~/components/ui/dialog";
import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { useThreadPopout, useThreadPopoutStore } from "~/threadPopoutStore";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModInfo } from "../shared/protocol.ts";
import { focusPage, Frame } from "./Frame.tsx";
import { ModIcon } from "./Icon.tsx";
import { getState, update, useHub, useMod } from "./hub.ts";
import { type OpenTab, placeTabs } from "./tabs.ts";
import { useLanguage } from "./language.ts";
import { Trouble } from "./Trouble.tsx";
import { wordsIn } from "./words.ts";

function useRouteThread(): ScopedThreadRef | null {
  const target = resolveThreadRouteTarget(useParams({ strict: false }));
  const draft = useComposerDraftStore((store) => (target?.kind === "draft" ? store.getDraftSession(target.draftId as DraftId) : null));
  return target?.kind === "server" ? target.threadRef : draft ? { environmentId: draft.environmentId, threadId: draft.threadId } : null;
}
/** The thread whose right panel this window shows. One in a window of its own takes its panel along. */
function usePanelThread(): ScopedThreadRef | null {
  const ref = useRouteThread();
  return useThreadPopout(ref) ? null : ref;
}
/** A thread that stands in the right panel, beside the open one. */
export const SideThread = createContext<ScopedThreadRef | null>(null);
/** The thread whose own window this stands in, or null in the main one. */
export function useApartThread(): ScopedThreadRef | null {
  const view = useOwnerWindow();
  return useThreadPopoutStore((store) => store.popouts.find((popout) => popout.window === view)?.threadRef) ?? null;
}
/** The thread a writing box belongs to. */
export function useWritingThread(): ScopedThreadRef | null {
  const route = useRouteThread(), side = use(SideThread), apart = useApartThread();
  return side ?? apart ?? route;
}

/*
 * A tab's page stays the same page while the reader looks at another tab or thread: scrolled, typed and opened things stay.
 * So each has a box of its own that moves into the panel and out of it. moveBefore keeps a frame running; without it the page starts over.
 */
const boxes = new Map<string, HTMLElement>(), slots = new Map<string, HTMLElement>();
let parking: HTMLElement | null = null;
function settle(id: string) {
  const box = boxes.get(id), target = slots.get(id) ?? parking;
  if (!box || !target || box.parentNode === target) return;
  const move = (target as { moveBefore?: (node: Node, before: null) => void }).moveBefore;
  if (move && box.isConnected && target.isConnected) move.call(target, box, null); else target.append(box);
}

function TabFrame({ mod, file }: { mod: ModInfo; file: string }) {
  const [box] = useState(() => Object.assign(document.createElement("div"), { style: "height: 100%" }));
  useLayoutEffect(() => {
    boxes.set(mod.id, box);
    settle(mod.id);
    return () => { boxes.delete(mod.id); box.remove(); };
  }, [mod.id, box]);
  return createPortal(<Frame mod={mod} file={file} />, box);
}
export function TabFrames() {
  const { mods, tabs, front, byThread, threadKey } = useHub(), ref = usePanelThread(), [seen] = useState(() => new Set<string>());
  for (const id of tabs) seen.add(id);
  // One that was open here stays the same page while the reader looks at a thread without it.
  const kept = [...seen].filter((id) => tabs.includes(id) || Object.values(byThread).some((there) => there.tabs.includes(id)));
  const pages = kept.flatMap((id) => { const mod = mods.find((one) => one.id === id); return mod?.places.panel ? [{ mod, file: mod.places.panel }] : []; });
  const names = JSON.stringify(tabs.flatMap((id) => pages.filter((one) => one.mod.id === id)).map(({ mod: { id, title } }) => ({ id, title })));
  // Before the thread is painted, so its panel doesn't open a moment later.
  useLayoutEffect(() => placeTabs(ref, JSON.parse(names) as OpenTab[]), [ref?.environmentId, ref?.threadId, threadKey, names, front]);
  return <div ref={(element) => { parking = element; }} hidden>{pages.map(({ mod, file }) => <TabFrame key={mod.id} mod={mod} file={file} />)}</div>;
}
export function TabContent({ id }: { id: string }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!slot) return;
    slots.set(id, slot);
    settle(id);
    // This runs before T3 Code takes the panel off the page, so the box leaves in time.
    return () => { if (slots.get(id) === slot) { slots.delete(id); settle(id); } };
  }, [id, slot]);
  return <div ref={setSlot} data-mod-panel={id} style={{ flex: 1, minHeight: 0, background: "var(--background)" }} />;
}
export function TabIcon({ id }: { id: string }) {
  const mod = useMod(id);
  return (mod ? <ModIcon mod={mod} className="size-3" /> : null);
}

// T3 Code's dialog holds the focus among what it can see, and doesn't see into a mod's page. So whatever leaves goes back in.
document.addEventListener("focusin", ({ target }) => {
  if (!modalOpen || getState().pictures || !(target instanceof Element)) return;
  const modal = document.querySelector("[data-mod-modal]");
  if (!modal || (modal.contains(target) && !target.hasAttribute("data-base-ui-focus-guard"))) return;
  // Backwards out of the page comes the last thing beside it, forwards the page's first.
  const isBefore = ((modal.querySelector("iframe")?.compareDocumentPosition(target) ?? 0) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  if (isBefore) [...modal.querySelectorAll("button")].at(-1)?.focus(); else focusPage(modal);
}, true);
// T3 Code's shortcuts sleep behind the window. This stands before its own listeners, which come with its page.
const ITS_OWN = ["Tab", "Escape", "Enter", " "];
let modalOpen = false;
window.addEventListener("keydown", (event) => { if (modalOpen && !getState().pictures && !ITS_OWN.includes(event.key)) event.stopImmediatePropagation(); }, true);

/** T3 Code's own viewer: zoom, the next and the previous, Escape. */
function Pictures() {
  const { pictures } = useHub();
  if (!pictures) return null;
  return <ExpandedImageDialog preview={{ images: pictures.images.map(({ src, name }) => ({ src, name })), index: pictures.index }} onClose={() => { update({ pictures: null }); requestAnimationFrame(pictures.back); }} />;
}
/** Over the window they are a part of it, or a click on them would count as one beside it. */
export function PicturesAlone() { return useHub().modal === null ? <Pictures /> : null; }

export function Modal() {
  const mod = useMod(useHub().modal), file = mod?.places.modal ?? mod?.places.page ?? mod?.places.panel, words = wordsIn(useLanguage());
  // One that can't show anything says why.
  const isOpen = mod !== null && (file !== undefined || mod.error !== undefined), close = () => update({ modal: null });
  useLayoutEffect(() => { modalOpen = isOpen; return () => { modalOpen = false; }; }, [isOpen]);
  /** Closed from inside the page, T3 Code's window gets the keys back by itself, and gives them to its writing box. On Linux it loses them together with the page. */
  const isFromInside = useRef(false), closed = () => {
    // The page goes right after this.
    if (isFromInside.current) setTimeout(() => { if (document.activeElement === document.body) window.focus(); }, 100);
    isFromInside.current = false;
  };
  // The window fades out with what it showed.
  const [last, setLast] = useState(mod?.id);
  if (mod && last !== mod.id) setLast(mod.id);
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) close(); }} onOpenChangeComplete={(open) => { if (!open) closed(); }}>
      <DialogPopup aria-label={mod?.title} data-mod-modal={last} style={{ ...(mod && !file ? { maxWidth: "min(520px, 94vw)", paddingTop: 36 } : { maxWidth: "min(1400px, 94vw)", height: "min(940px, 90dvh)" }), overflow: "hidden" }} closeButtonSize="icon-sm">
        {mod && file ? (
          <>
            {/* A page that isn't made for this place doesn't know of the button in the corner. */}
            {mod.places.modal ? null : <header title={mod.error} style={{ height: 44, flexShrink: 0, display: "flex", alignItems: "center", gap: 6, padding: "0 16px", fontSize: "var(--text-sm)", fontWeight: 500 }}>{mod.error ? <ModIcon mod={mod} /> : null}{mod.title}</header>}
            <div style={{ flex: 1, minHeight: 0 }}><Frame mod={mod} file={file} onEscape={() => { isFromInside.current = true; close(); }} /></div>
            <Pictures />
          </>
        ) : mod?.error ? <Trouble mod={mod} /> : <p>{words.gone}</p>}
      </DialogPopup>
    </Dialog>
  );
}
