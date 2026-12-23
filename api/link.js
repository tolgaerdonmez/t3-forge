// @ts-check
// The way from a plugin's page or list file to its own server part.
/**
 * @param {string} base @param {(message: import("../shared/protocol.ts").FromPlugin) => void} post to T3 Code's page
 * @param {(topic: string, work: () => unknown) => void} [tell] around the plugin's own code for a topic
 */
function t3Link(base, post, tell = (_topic, work) => void work()) {
  /** @type {Map<string, Set<(value: any) => void>>} */
  const topics = new Map();
  /** @type {Map<string, unknown>} */
  const last = new Map();
  const notSent = () => Object.assign(new Error("Not sent: the plugins' hub gave no answer. Try again"), { name: "NotSentError" });
  return {
    /** @param {string} name @param {unknown} [input] @returns {Promise<any>} */
    async call(name, input) {
      const body = input === undefined ? "" : JSON.stringify(input), late = new AbortController();
      // The answer begins as soon as the hub has taken the call. One it doesn't take is taken back: a press that works minutes later does harm.
      // Its answer may lie behind this in the queue of a page that stood still, so that comes first.
      let timer = setTimeout(() => { timer = setTimeout(() => late.abort(), 100); }, 6000);
      let response;
      try { response = await fetch(`${base}@call/${name}?at=${Date.now()}`, { method: "POST", body, signal: late.signal }); }
      catch { throw notSent(); }
      finally { clearTimeout(timer); }
      if (response.status === 410) throw notSent();
      if (!response.ok) throw new Error(await response.text());
      const { value, error } = await response.json();
      if (error !== undefined) throw new Error(error);
      return value;
    },
    /** @param {string} topic @param {(value: any) => void} watch */
    on(topic, watch) {
      const set = topics.get(topic);
      if (set) { set.add(watch); if (last.has(topic)) tell(topic, () => watch(last.get(topic))); }
      // T3 Code's page keeps the one connection for all plugins and answers with the last value.
      else { topics.set(topic, new Set([watch])); post({ t3: "listen", topic }); }
      return () => void topics.get(topic)?.delete(watch);
    },
    /** @param {{ topic: string, value: string }} told */
    hear({ topic, value: text }) {
      const value = text === "" ? undefined : JSON.parse(text);
      last.set(topic, value);
      for (const watch of topics.get(topic) ?? []) tell(topic, () => watch(value));
    },
  };
}
