// @ts-check
/// <reference path="./types.d.ts" />
// What a plugin's page gets as `t3`. The page runs in a sandboxed frame: this file is its only way out.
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
  let timesOpened = 0;
  const opened = () => ({ thread: context.opened.thread });
  // The page around this one belongs to the hub; T3 Code is above it.
  const host = parent.parent;
  // It draws a thread's own window from its main one, and then speaks from there.
  const isHost = (/** @type {MessageEventSource | null} */ source) => source !== null && (source === host || source === host.opener);
  let calls = 0;
  /** @param {import("../shared/protocol.ts").FromPlugin} message */
  const post = (message) => host.postMessage(message, { targetOrigin: "*", includeUserActivation: true });
  // The browser vouches for the press. Without one, T3 Code asks and then closes a page that got the keys while the reader wrote elsewhere.
  for (const type of ["pointerdown", "pointerup"]) addEventListener(type, () => post({ t3: "pressed" }), true);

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
    if (data.t3 === "focus") takeKeys(data.back);
    if (data.t3 === "keys") post({ t3: "keys" });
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

  /** @type {EventSource | null} */
  let events = null;
  /** @type {Map<string, Set<(value: any) => void>>} */
  const topics = new Map();
  /** @type {Map<string, unknown>} */
  const last = new Map();
  window.t3 = {
    api: 1,
    get input() { return context?.input ?? null; },
    get thread() { return context?.thread ?? null; },
    get language() { return context?.language ?? "en"; },
    onContext(watch) { watchers.add(watch); if (context) watch(context); return () => void watchers.delete(watch); },
    onOpen(watch) { openers.add(watch); if (context?.opened) watch(opened()); return () => void openers.delete(watch); },
    async call(name, input) {
      const response = await fetch(`${base}@call/${name}`, { method: "POST", body: input === undefined ? "" : JSON.stringify(input) });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
    on(topic, watch) {
      const set = topics.get(topic) ?? new Set();
      topics.set(topic, set.add(watch));
      if (last.has(topic)) watch(last.get(topic));
      if (!events) {
        events = new EventSource(`${base}@events`);
        events.addEventListener("topic", (event) => {
          const { topic, value } = JSON.parse(event.data);
          last.set(topic, value);
          for (const watch of topics.get(topic) ?? []) watch(value);
        });
      }
      return () => void set.delete(watch);
    },
    threads: { list: () => ask("threads.list"), open: (thread) => ask("threads.open", thread), send: (thread, text) => ask("threads.send", { thread, text }) },
    openLink: (url) => ask("openLink", String(url)),
    open: (place) => ask("open", place),
    close: () => ask("close"),
    pictures: (pictures, index = 0) => ask("pictures", { pictures, index }),
    status: (status) => ask("status", status),
  };

  // Whoever writes the plugin sees these in its log and beside its name.
  const failed = (/** @type {unknown} */ message) => void fetch(`${base}@error`, { method: "POST", body: JSON.stringify({ message: String(message), since: performance.timeOrigin }) }).catch(() => {});
  addEventListener("error", (event) => {
    // The browser's note that a size settled one frame later. Nothing is wrong.
    if (event.message?.startsWith("ResizeObserver loop")) return;
    if (event.message === "Script error.") return failed('A mistake in a file the browser says nothing about. Load it with <script type="module" src="…"> to see it');
    failed(event.message ? `${event.error?.message ?? event.message} (${(event.filename ?? "").replace(base, "")}:${event.lineno})` : `Could not load ${/** @type {any} */ (event.target)?.src ?? /** @type {any} */ (event.target)?.href ?? "a file"}`.replace(base, ""));
  }, true);
  addEventListener("unhandledrejection", (event) => failed(event.reason?.message ?? event.reason));
  addEventListener("securitypolicyviolation", (event) => failed(`Not allowed: ${event.effectiveDirective.replace("-src", "")} from ${event.blockedURI || "this page"}. Hosts belong in "uses" as network:<host>`));

  new ResizeObserver(() => post({ t3: "height", value: document.body?.scrollHeight ?? 0 })).observe(document.documentElement);
  post({ t3: "ready" });
}
// Run as the page's own code. From a script of another address, which this is to a sandboxed frame, browsers hide mistakes:
// a plugin that forgets a right would hear nothing.
{
  const { src } = /** @type {HTMLScriptElement} */ (document.currentScript), inline = document.createElement("script");
  inline.textContent = `(${start})(${JSON.stringify(new URL(".", src).href)});`;
  document.head.append(inline);
  inline.remove();
}
