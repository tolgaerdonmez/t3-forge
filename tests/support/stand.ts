/** Stands in for T3 Code's page: shows a plugin's frame and answers it by the words of shared/protocol.ts. So the plugin API is checked without T3 Code. */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { type FrameLocator, type Page, test as base } from "@playwright/test";
import type { FromPlugin, ThreadInfo } from "../../shared/protocol.ts";
import { Desk } from "./desk.ts";

export const thread = (title: string, more: Partial<ThreadInfo> = {}): ThreadInfo => ({ id: `e:${title}`, environmentId: "e", threadId: title, title, project: "demo", section: "active", status: "idle", group: null, pinned: false, model: "m", branch: null, createdAt: "2030-01-01T00:00:00Z", askedAt: null, ...more });
const HTML = `<!doctype html><title>stand</title><script>
window.heard = []; window.context = { theme: { appearance: "dark", variables: { "--primary": "rgb(1, 2, 3)" } }, input: { id: 7 }, thread: null }; window.answers = {};
addEventListener("message", ({ data, source }) => {
  const frame = document.querySelector("iframe");
  if (source !== frame?.contentWindow) return;
  heard.push(data);
  if (data.t3 === "ready") source.postMessage(window.threads ? { t3: "threads", value: threads } : { t3: "context", value: context, draft: heard.findLast((one) => one.t3 === "draft")?.value }, "*");
  if (data.t3 === "call") source.postMessage({ t3: "result", id: data.id, ...(answers[data.method] ?? { error: "refused" }) }, "*");
});
window.show = (src) => { const frame = document.createElement("iframe"); frame.sandbox = "allow-scripts allow-forms"; frame.src = src; document.body.replaceChildren(frame); };
window.tell = (message) => document.querySelector("iframe").contentWindow.postMessage(message, "*");
</script>`;

export class Stand {
  readonly page: Page;
  readonly desk: Desk;
  constructor(page: Page, desk: Desk) { this.page = page; this.desk = desk; }
  get frame(): FrameLocator { return this.page.frameLocator("iframe"); }
  /** Another site than the stand's own, as in T3 Code. */
  async address(id: string, file: string) { return `${this.desk.hubUrl.replace("127.0.0.1", "localhost")}${(await this.desk.plugin(id))!.base}/${file}`; }
  async show(id: string, file: string) { await this.page.evaluate((src) => (window as any).show(src), await this.address(id, file)); }
  async list(id: string, file: string, threads: ThreadInfo[], view: Record<string, unknown> = {}) {
    await this.page.evaluate((value) => { (window as any).threads = value; }, { threads, view });
    await this.show(id, `@list.html?file=${file}`);
  }
  tell = (message: unknown) => this.page.evaluate((value) => (window as any).tell(value), message);
  heard = (): Promise<FromPlugin[]> => this.page.evaluate(() => (window as any).heard);
}
export const test = base.extend<{ desk: Desk; stand: Stand }>({
  desk: async ({}, use) => { const desk = new Desk(); await use(desk); await desk.close(); },
  stand: async ({ desk, page }, use) => {
    const server = http.createServer((_request, response) => response.writeHead(200, { "content-type": "text/html" }).end(HTML));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await desk.startHub([url]);
    await page.goto(url);
    await use(new Stand(page, desk));
    await new Promise((resolve) => server.close(resolve));
  },
});
export { expect } from "@playwright/test";
