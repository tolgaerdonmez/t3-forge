// What a mod's list file gets as `t3`. The file exports { controls, list(threads, view), jumps?(threads, view), onMove(move, view), onMenu(entry, id, view) }. The one for beside an answer exports { beside(thread) }.
async function start([base, file, place]) {
  let mod = null, given = null, moves = 0;
  const server = t3Link(base, (message) => postMessage(message));
  /** Something the reader did with a row. What the mod returns changes the choices in its menus, here at once and then in T3 Code. */
  const did = (what) => {
    try {
      const view = what(given.view);
      if (typeof view !== "object" || view === null || view instanceof Promise) return run();
      given = { ...given, view: { ...given.view, ...view } };
      run(view);
    } catch (error) { postMessage({ t3: "list", error: String(error) }); }
  };
  const run = (view) => {
    if (!mod || !given) return;
    try {
      const items = place === "beside" ? given.threads.map((thread) => ({ id: thread.id, html: mod.beside(thread) })) : mod.list(given.threads, given.view);
      // Optional: where thread.jump.1..9 should lead instead of the rows T3 Code has. An older host ignores it.
      const jumps = place === "beside" || typeof mod.jumps !== "function" ? undefined : mod.jumps(given.threads, given.view);
      postMessage({ t3: "list", value: place === "beside" ? { items } : { controls: mod.controls ?? [], items, ...(jumps === undefined ? {} : { jumps }), ...(moves > 0 ? { moves } : {}) }, ...(view ? { view } : {}) });
    }
    catch (error) { postMessage({ t3: "list", error: String(error) }); }
  };
  addEventListener("message", ({ data }) => { if (data?.t3 === "threads") { given = data.value; run(); }
    if (data?.t3 === "moved" && mod && given) { moves = data.count; did((view) => mod.onMove?.(data.value, view)); }
    if (data?.t3 === "picked" && mod && given) did((view) => mod.onMenu?.(data.entry, data.thread, view));
    if (data?.t3 === "topic") server.hear(data); });
  globalThis.t3 = {
    api: 1,
    get language() { return given?.language ?? "en"; },
    refresh: () => run(),
    call: server.call,
    on: server.on,
  };
  try {
    mod = (await import(`${base}${file}`)).default;
    if (typeof mod?.[place] !== "function") throw new TypeError(`${file} must export default { ${place === "beside" ? "beside(thread)" : "list(threads, view)"} }`);
    run();
  } catch (error) { postMessage({ t3: "list", error: String(error) }); }
}
