// What a plugin's list file gets as `t3`. The file exports { controls, list(threads, view) }. The one for beside an answer exports { beside(thread) }.
async function start([base, file, place]) {
  let plugin = null, given = null, events = null;
  const topics = new Map();
  const run = () => {
    if (!plugin || !given) return;
    try { postMessage({ t3: "list", value: place === "beside" ? { items: given.threads.map((thread) => ({ id: thread.id, html: plugin.beside(thread) })) } : { controls: plugin.controls ?? [], items: plugin.list(given.threads, given.view) } }); }
    catch (error) { postMessage({ t3: "list", error: String(error) }); }
  };
  addEventListener("message", ({ data }) => { if (data?.t3 === "threads") { given = data.value; run(); } });
  globalThis.t3 = {
    api: 1,
    get language() { return given?.language ?? "en"; },
    refresh: run,
    async call(name, input) {
      const response = await fetch(`${base}@call/${name}`, { method: "POST", body: input === undefined ? "" : JSON.stringify(input) });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
    on(topic, watch) {
      const set = topics.get(topic) ?? new Set();
      topics.set(topic, set.add(watch));
      if (!events) {
        events = new EventSource(`${base}@events`);
        events.addEventListener("topic", (event) => { const { topic, value } = JSON.parse(event.data); for (const watch of topics.get(topic) ?? []) watch(value); });
      }
      return () => void set.delete(watch);
    },
  };
  try {
    plugin = (await import(`${base}${file}`)).default;
    if (typeof plugin?.[place] !== "function") throw new TypeError(`${file} must export default { ${place === "beside" ? "beside(thread)" : "list(threads, view)"} }`);
    run();
  } catch (error) { postMessage({ t3: "list", error: String(error) }); }
}
