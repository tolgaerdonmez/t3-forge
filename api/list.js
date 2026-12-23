// What a plugin's list file gets as `t3`. The file exports { controls, list(threads, view), onMove(move, view), onMenu(entry, id, view) }. The one for beside an answer exports { beside(thread) }.
async function start([base, file, place]) {
  let plugin = null, given = null, moves = 0;
  const server = t3Link(base, (message) => postMessage(message));
  /** Something the reader did with a row. What the plugin returns changes the choices in its menus, here at once and then in T3 Code. */
  const did = (what) => {
    try {
      const view = what(given.view);
      if (typeof view !== "object" || view === null || view instanceof Promise) return run();
      given = { ...given, view: { ...given.view, ...view } };
      run(view);
    } catch (error) { postMessage({ t3: "list", error: String(error) }); }
  };
  const run = (view) => {
    if (!plugin || !given) return;
    try { postMessage({ t3: "list", value: place === "beside" ? { items: given.threads.map((thread) => ({ id: thread.id, html: plugin.beside(thread) })) } : { controls: plugin.controls ?? [], items: plugin.list(given.threads, given.view), ...(moves > 0 ? { moves } : {}) }, ...(view ? { view } : {}) }); }
    catch (error) { postMessage({ t3: "list", error: String(error) }); }
  };
  addEventListener("message", ({ data }) => { if (data?.t3 === "threads") { given = data.value; run(); }
    if (data?.t3 === "moved" && plugin && given) { moves = data.count; did((view) => plugin.onMove?.(data.value, view)); }
    if (data?.t3 === "picked" && plugin && given) did((view) => plugin.onMenu?.(data.entry, data.thread, view));
    if (data?.t3 === "topic") server.hear(data); });
  globalThis.t3 = {
    api: 1,
    get language() { return given?.language ?? "en"; },
    refresh: () => run(),
    call: server.call,
    on: server.on,
  };
  try {
    plugin = (await import(`${base}${file}`)).default;
    if (typeof plugin?.[place] !== "function") throw new TypeError(`${file} must export default { ${place === "beside" ? "beside(thread)" : "list(threads, view)"} }`);
    run();
  } catch (error) { postMessage({ t3: "list", error: String(error) }); }
}
