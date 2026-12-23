/** Stands in for T3 Code's page: shows a plugin's frame and answers it by the words of shared/protocol.ts. For checking plugins and the plugin API without T3 Code. */
import fs from "node:fs";
import http from "node:http";
import { stripTypeScriptTypes } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Context, ThreadInfo } from "../../shared/protocol.ts";

/** T3 Code's own colors, as its page hands them to plugins. */
export const THEMES = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "themes.json"), "utf8")) as Record<"light" | "dark", Context["theme"]>;

export const thread = (title: string, more: Partial<ThreadInfo> = {}): ThreadInfo => ({ id: `e:${title}`, environmentId: "e", threadId: title, title, link: `[${title}](t3-thread://v2/e/${encodeURIComponent(title)})`, project: "demo", projectIcon: null, section: "active", status: "idle", unseen: false, group: null, groupId: null, groupIcon: null, pinned: false, harness: "Claude", model: "m", device: "Laptop", branch: null, folder: null, projectFolder: null, parent: null, createdAt: "2030-01-01T00:00:00Z", askedAt: null, activeAt: null, ...more });

const HTML = `<!doctype html><title>stand</title><style>body { margin: 0; } iframe { border: 0; display: block; width: 100%; height: 100vh; }</style><script type="module">
import { followTopics, hearTopics } from "./topics.js";
let events, topics;
window.heard = []; window.refused = []; window.context = { theme: { appearance: "dark", variables: { "--primary": "rgb(1, 2, 3)" } }, input: { id: 7 }, thread: null, language: "en" }; window.answers = {};
addEventListener("message", ({ data, source }) => {
  const frame = document.querySelector("iframe")?.contentWindow;
  // A list file stands alone, a page inside the hub's.
  if (!frame || (source !== frame && !(frame.length > 0 && source === frame[0]))) return;
  heard.push(data);
  if (data.t3 === "listen") topics.listen(data.topic);
  if (data.t3 === "ready") source.postMessage(window.threads ? { t3: "threads", value: threads } : { t3: "context", value: context, draft: heard.findLast((one) => one.t3 === "draft")?.value }, "*");
  if (data.t3 === "call") {
    const answer = answers[data.method] ?? { error: "refused" };
    if (answer.error) refused.push(answer.error);
    source.postMessage({ t3: "result", id: data.id, ...answer }, "*");
  }
});
window.show = (src, key) => {
  const { origin, pathname } = new URL(src);
  if (!events) followTopics(events = new EventSource(\`\${origin}/events?key=\${encodeURIComponent(key)}\`));
  topics?.stop(); topics = hearTopics(pathname.split("/")[3], tell);
  const frame = document.createElement("iframe"); frame.sandbox = "allow-scripts allow-forms"; frame.src = src; document.body.replaceChildren(frame);
};
window.tell = (message) => { const frame = document.querySelector("iframe").contentWindow; (frame.length > 0 ? frame[0] : frame).postMessage(message, "*"); };
</script>`;
/** The host's own code for what server parts tell. */
const TOPICS = stripTypeScriptTypes(fs.readFileSync(path.join(import.meta.dirname, "../../host/topics.ts"), "utf8"));

export async function startStand(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer(({ url }, response) => (url === "/topics.js" ? response.writeHead(200, { "content-type": "text/javascript" }).end(TOPICS) : response.writeHead(200, { "content-type": "text/html" }).end(HTML)));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); return new Promise((resolve) => server.close(() => resolve())); } };
}
/** Another site than the stand's own, as in T3 Code. */
export const pluginAddress = (hubPort: number | string, base: string, file: string) => `http://localhost:${hubPort}${base}/${file}`;
