// @ts-check
/// <reference path="./types.d.ts" />
// What a mod's page gets as `t3`. The page runs in a sandboxed frame: this file is its only way out.
/** @param {string} base */
function start(base) {
  /** @type {Map<number, { resolve: (value: any) => void, reject: (error: Error) => void }>} */
  const waiting = new Map();
  /** @type {Set<(context: any) => void>} */
  const watchers = new Set();
  /** @type {any} */
  let context = null;
  /** @type {Set<(opened: any) => void>} */
  const openers = new Set();
  /** What the page does with the writing box. @type {any} */
  let writes = {};
  let timesOpened = 0;
  const opened = () => ({ thread: context.opened.thread, action: context.opened.action === true, ...(context.opened.show === undefined ? {} : { show: context.opened.show }), ...(context.opened.entry === undefined ? {} : { entry: context.opened.entry }) });
  // The page around this one belongs to the hub; T3 Code is above it.
  const host = parent.parent;
  // It draws a thread's own window from its main one, and then speaks from there.
  const isHost = (/** @type {MessageEventSource | null} */ source) => source !== null && (source === host || source === host.opener);
  let calls = 0;
  /** @param {import("../shared/protocol.ts").FromMod} message */
  const post = (message) => host.postMessage(message, { targetOrigin: "*", includeUserActivation: true });
  /** The topic whose news the mod is handling. @type {string | undefined} */
  let topic;
  const server = t3Link(base, post, (name, work) => {
    topic = name;
    // Reported like any other mistake, and the next one who listens hears it all the same.
    try { const done = work(); if (done instanceof Promise) done.catch((error) => rejected(error, name)); } catch (error) { reportError(error); } finally { topic = undefined; }
  });
  // The browser vouches for the press. Without one, T3 Code asks and then closes a page that got the keys while the reader wrote elsewhere.
  for (const type of ["pointerdown", "pointerup"]) addEventListener(type, () => post({ t3: "pressed" }), true);
  // One that showed itself stays once the reader turns to it. T3 Code can't see the pointer in here.
  let toldFor = 0;
  const turned = () => { if (context?.opened?.show !== undefined && toldFor !== context.opened.count) { toldFor = context.opened.count; post({ t3: "moved" }); } };
  addEventListener("pointermove", (event) => { if (event.movementX !== 0 || event.movementY !== 0) turned(); }, true);
  addEventListener("wheel", turned, { capture: true, passive: true });

  addEventListener("message", ({ data, source }) => {
    if (!isHost(source) || typeof data !== "object" || data === null) return;
    if (data.t3 === "context") {
      context = data.value;
      const root = document.documentElement;
      for (const [name, value] of Object.entries(context.theme.variables)) root.style.setProperty(name, value);
      // A frame whose root names another color scheme than its surroundings is filled with a color. So only what is on the page names it.
      root.style.colorScheme = data.through ? "normal" : context.theme.appearance;
      if (data.through) root.style.background = "transparent";
      if (document.body) document.body.style.colorScheme = context.theme.appearance;
      // On a phone T3 Code's own parts are a step larger, and so are those of @base.css.
      root.toggleAttribute("data-dark", context.theme.appearance === "dark");
      root.toggleAttribute("data-phone", context.phone === true);
      for (const watch of watchers) watch(context);
      if (context.opened && context.opened.count !== timesOpened) { timesOpened = context.opened.count; for (const watch of openers) watch(opened()); }
      if (data.draft) keepDraft(data.draft);
      // The window in the middle takes the keys as soon as it is there.
      if (data.focus) takeKeys();
    }
    // Only bytes: a page can load nothing from T3 Code.
    if (data.t3 === "fonts") for (const { family, data: file, ...rest } of data.fonts) document.fonts.add(new FontFace(family, file, rest));
    if (data.t3 === "topic") server.hear(data);
    if (data.t3 === "focus") takeKeys(data.back);
    if (data.t3 === "keys") post({ t3: "keys" });
    if (data.t3 === "writing") writes.change?.(data.has);
    if (data.t3 === "choose") writes.choose?.(data.index, data.key);
    if (data.t3 === "back") writes.back?.();
    if (data.t3 === "written") Promise.resolve().then(() => writes.send(data.text, data.key)).then(() => post({ t3: "taken", id: data.id }), (error) => post({ t3: "taken", id: data.id, error: String(error?.message ?? error) }));
    if (data.t3 === "result") {
      const call = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) call?.reject(new Error(data.error)); else call?.resolve(data.value);
    }
  });
  // Keys pressed in here never reach T3 Code. Escape closes the window in the middle, unless the page used it itself.
  addEventListener("keydown", (event) => { if (event.key === "Escape" && !event.isComposing) setTimeout(() => { if (!event.defaultPrevented) post({ t3: "escape" }); }); });
  /** The browser forgets who had the keys as soon as they leave the page. @type {EventTarget | null} */
  let hadKeys = null;
  addEventListener("focusin", ({ target }) => { hadKeys = target; });
  /** The next Tab goes to the first thing on the page; `back`: to what had the keys last. @param {boolean} [back] */
  function takeKeys(back = false) {
    if (document.hasFocus()) return;
    window.focus();
    if (document.activeElement !== document.body) return;
    if (back && hadKeys instanceof HTMLElement && hadKeys.isConnected) return hadKeys.focus({ preventScroll: true });
    const root = document.documentElement;
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
    root.removeAttribute("tabindex");
  }
  /** @param {string} method @param {unknown} [input] @returns {Promise<any>} */
  const ask = (method, input) => new Promise((resolve, reject) => { waiting.set(++calls, { resolve, reject }); post({ t3: "call", id: calls, method, input }); });

  // Text typed into fields with an id or a name outlives an edit of the page.
  const fields = () => /** @type {HTMLInputElement[]} */ ([...document.querySelectorAll("input[id],input[name],textarea[id],textarea[name]")]).filter((field) => !["password", "checkbox", "radio", "file", "hidden"].includes(field.type));
  /** @param {HTMLInputElement} field */
  const nameOf = (field) => field.id || field.name;
  /** Text whose field isn't on the page yet. @type {Record<string, string>} */
  let unplaced = {};
  addEventListener("input", () => post({ t3: "draft", value: { text: { ...unplaced, ...Object.fromEntries(fields().filter((field) => field.value).map((field) => [nameOf(field), field.value])) }, focus: document.activeElement?.id ?? "" } }));
  /** @param {{ text: Record<string, string>, focus: string }} draft */
  function keepDraft(draft) {
    unplaced = draft.text;
    const restore = () => {
      for (const field of fields()) {
        const text = unplaced[nameOf(field)];
        if (text === undefined) continue;
        delete unplaced[nameOf(field)];
        field.value = text;
        // The page's own code may do something with what is typed.
        field.dispatchEvent(new Event("input", { bubbles: true }));
        if (draft.focus && draft.focus === field.id) field.focus();
      }
    };
    const begin = () => { restore(); new MutationObserver(restore).observe(document.documentElement, { childList: true, subtree: true }); };
    // The page's own code listens from here on.
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", begin, { once: true }); else begin();
  }

  window.t3 = {
    api: 1,
    get input() { return context?.input ?? null; },
    get thread() { return context?.thread ?? null; },
    get language() { return context?.language ?? "en"; },
    onContext(watch) { watchers.add(watch); if (context) watch(context); return () => void watchers.delete(watch); },
    onOpen(watch) { openers.add(watch); if (context?.opened) watch(opened()); return () => void openers.delete(watch); },
    call: server.call,
    on: server.on,
    threads: { list: () => ask("threads.list"), open: (thread) => ask("threads.open", thread), send: (thread, text) => ask("threads.send", { thread, text }) },
    writingBox: { take: (question, answers) => { if (answers) writes = answers; return ask("writingBox", question); }, focus: () => ask("writingBox.focus"), send: () => ask("writingBox.send") },
    usage: () => ask("usage"),
    openLink: (url) => ask("openLink", String(url)),
    open: (place, other) => ask("open", other ? { ...other, place } : place),
    close: () => ask("close"),
    pictures: (pictures, index = 0) => ask("pictures", { pictures, index }),
    status: (status) => ask("status", status),
  };

  // Whoever writes the mod sees these in its log and beside its name.
  const failed = (/** @type {unknown} */ message, about = topic) => void fetch(`${base}@error`, { method: "POST", body: JSON.stringify({ message: String(message), since: performance.timeOrigin, topic: about }) }).catch(() => {});
  // A press the hub didn't take is no mistake of the mod's. Where its page says nothing, T3 Code does.
  const rejected = (/** @type {any} */ reason, about = topic) => { if (reason?.name === "NotSentError") post({ t3: "lost" }); else failed(reason?.message ?? reason, about); };
  addEventListener("error", (event) => {
    // The browser's note that a size settled one frame later. Nothing is wrong.
    if (event.message?.startsWith("ResizeObserver loop")) return;
    if (event.message === "Script error.") return failed('A mistake in a file the browser says nothing about. Load it with <script type="module" src="…"> to see it');
    failed(event.message ? `${event.error?.message ?? event.message} (${(event.filename ?? "").replace(base, "")}:${event.lineno})` : `Could not load ${/** @type {any} */ (event.target)?.src ?? /** @type {any} */ (event.target)?.href ?? "a file"}`.replace(base, ""));
  }, true);
  addEventListener("unhandledrejection", (event) => rejected(event.reason));
  addEventListener("securitypolicyviolation", (event) => {
    const blocked = event.blockedURI, hosts = /^(?:https?|wss?):/i.test(blocked) ? ' Hosts belong in "uses" as network:<host>' : "";
    failed(`Not allowed: ${event.effectiveDirective.replace("-src", "")} from ${blocked || "this page"}.${hosts}`);
  });

  new ResizeObserver(() => post({ t3: "height", value: document.body?.scrollHeight ?? 0 })).observe(document.documentElement);
  post({ t3: "ready" });
}
// Run as the page's own code. From a script of another address, which this is to a sandboxed frame, browsers hide mistakes:
// a mod that forgets a right would hear nothing.
{
  const { src } = /** @type {HTMLScriptElement} */ (document.currentScript), inline = document.createElement("script");
  inline.textContent = `${t3Link}\n(${start})(${JSON.stringify(new URL(".", src).href)});`;
  document.head.append(inline);
  inline.remove();
}
