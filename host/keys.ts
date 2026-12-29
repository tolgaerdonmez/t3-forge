/**
 * While the reader is in a field of T3 Code, no mod's page may take the keys. A browser lets any frame take them and has
 * no rule against it, and a frame that keeps trying can't be held off. An honest page may do it once by mistake, so the
 * keys only go back then. One that takes them again at once, or a third time, is closed.
 */
interface Page { pressedAt: number; tookAt: number; isTaking: boolean; hasAnswered: boolean; times: number; backAt: number; readonly ask: () => void; readonly shut: () => void }
const pages = new Map<Element, Page>();
/** Frames that stand on the page now. `ask`: the page answers, after the word of any press before. `shut` takes the mod's page away before it returns: each moment later is a letter more. */
export function watchPage(frame: Element, ask: () => void, shut: () => void) { pages.set(frame, { pressedAt: -Infinity, tookAt: -Infinity, isTaking: false, hasAnswered: false, times: 0, backAt: -Infinity, ask, shut }); return () => void pages.delete(frame); }
/** Who wrote in T3 Code this short a while ago may still be writing. */
const WRITING_MS = 500, AT_ONCE_MS = 150;
let typedAt = -Infinity, movedAt = -Infinity, pointer = "";
/**
 * A press the browser itself vouches for, in this page. It vouches for a key in the same way, also for one the page took. But a
 * press tells of itself in the moment it leads the keys there, and whoever was writing moves the pointer before.
 */
export function pressedIn(view: Window, frame: Element): boolean {
  const page = pages.get(frame), now = performance.now();
  if (!page || (isTaking(view, frame) && (now - page.tookAt > AT_ONCE_MS || (page.tookAt - typedAt < WRITING_MS && movedAt < typedAt)))) return false;
  page.pressedAt = now;
  return true;
}
export const answered = (frame: Element) => { const page = pages.get(frame); if (page) page.hasAnswered = true; };
let handedAt = -Infinity;
/** The next page that takes the keys was given them, by Tab or by the host. */
export const handKeys = () => { handedAt = performance.now(); };

const SOON_MS = 500, PRESS_MS = 3000, LOOK_MS = 50, LOOKS = 3, LOOKS_UNANSWERED = 12, AGAIN_MS = 1000, TIMES = 3;
export const isField = (element: Element | null): element is HTMLElement => element !== null && (element.matches("input, textarea, select") || (element as HTMLElement).isContentEditable);

const looks = new WeakMap<Window, () => void>();
/** A letter meant for T3 Code is no press in the page that took it. */
export const isTaking = (view: Window, frame: Element) => { looks.get(view)?.(); return pages.get(frame)?.isTaking ?? true; };
/** For the main window and for each thread's own. */
export function guardKeys(view: Window) {
  if (looks.has(view)) return;
  const { document } = view;
  /** Where the reader writes, as long as nothing they did led away from it. */
  let field: HTMLElement | null = null, tookAt: number | null = null, looked = 0;
  const look = (isTimer = false) => {
    const at = document.activeElement, page = at ? pages.get(at) : undefined, now = performance.now();
    if (isField(at)) { field = at; tookAt = null; return; }
    // A field that went away, with a dialog for example, has nobody writing in it.
    if (!at || !page || !field?.isConnected) { if (page) page.isTaking = false; field = null; return; }
    const isNew = tookAt === null;
    tookAt ??= now;
    if (tookAt - handedAt < SOON_MS || tookAt - page.pressedAt < PRESS_MS) { field = null; page.isTaking = false; return; }
    page.isTaking = true;
    if (isNew) { page.tookAt = tookAt; looked = 0; page.hasAnswered = false; page.ask(); }
    // On a busy computer the keys go long before the page hears of the press that took them there. So it is asked; one that is silent has less than a second.
    if (!isTimer || ++looked < (page.hasAnswered ? LOOKS : LOOKS_UNANSWERED)) return;
    const shut = ++page.times >= TIMES || tookAt - page.backAt < AGAIN_MS;
    page.backAt = now; tookAt = null;
    view.focus();
    if (field.isConnected) field.focus({ preventScroll: true });
    if (shut) page.shut();
  };
  looks.set(view, () => look());
  view.addEventListener("keydown", (event) => { if (event.key === "Tab") handKeys(); if (isField(document.activeElement)) typedAt = performance.now(); }, true);
  // The browser tells of one at rest, too, when something moves below it.
  view.addEventListener("pointermove", ({ screenX, screenY }) => { const at = `${screenX} ${screenY}`; if (at !== pointer) movedAt = performance.now(); pointer = at; }, true);
  // Back in a field, an earlier press leads nowhere anymore.
  document.addEventListener("focusin", ({ target }) => { if (isField(target as Element)) for (const page of pages.values()) page.pressedAt = -Infinity; look(); }, true);
  view.addEventListener("blur", () => look());
  // A frame that takes the keys from another frame, or while another program is in front, says nothing here.
  const timer = setInterval(() => { if (view.closed) clearInterval(timer); else look(true); }, LOOK_MS);
}
