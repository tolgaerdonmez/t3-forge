/** One check's own world: a user folder with plugins, a hub, and T3 Code's page beside them. Nothing is shared but the test server. */
import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test as base, expect, type FrameLocator, type Page } from "@playwright/test";
import { ROOT } from "../../cli/run.ts";
import { envName } from "../../shared/brand.ts";
import { type Front, startFront } from "./front.ts";
import type { T3, ThreadName } from "./t3.ts";

export { expect };
export interface World extends T3 { readonly state: string; readonly ours: string; readonly plain: string }
export const world = (): World => JSON.parse(process.env.CHECK_WORLD ?? "null") as World;

export const SAMPLES = path.join(ROOT, "plugins"), FIXTURES = path.join(ROOT, "tests/fixtures/plugins");
const QUESTIONS = {
  name: { question: "Which name should the demo use?", note: "Sample data. Both are free.", options: ["First", "Second"] },
  release: { question: "Release today or on Monday?", note: "Sample data. All checks are green.", options: ["Today", "Monday"] },
};

export class Desk {
  readonly home = fs.mkdtempSync(path.join(os.tmpdir(), "desk-"));
  readonly own = path.join(this.home, "own");
  hubUrl = "";
  key = "";
  #hub: ChildProcess | null = null;

  /** Puts sample or fixture plugins into the user's folder. */
  add(...ids: string[]) {
    for (const id of ids) fs.cpSync(fs.existsSync(path.join(FIXTURES, id)) ? path.join(FIXTURES, id) : path.join(SAMPLES, id), path.join(this.own, id), { recursive: true });
    if (ids.includes("inbox")) for (const [id, question] of Object.entries(QUESTIONS)) this.data("inbox", `${id}.json`, question);
    return this;
  }
  data(plugin: string, file: string, value: unknown) {
    const target = path.join(this.home, "data", plugin, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof value === "string" ? value : JSON.stringify(value));
  }
  readData = (plugin: string, file: string) => JSON.parse(fs.readFileSync(path.join(this.home, "data", plugin, file), "utf8"));
  write(plugin: string, file: string, text: string) {
    fs.mkdirSync(path.join(this.own, plugin), { recursive: true });
    fs.writeFileSync(path.join(this.own, plugin, file), text);
  }
  edit(plugin: string, file: string, change: (text: string) => string) {
    const target = path.join(this.own, plugin, file), before = fs.readFileSync(target, "utf8"), after = change(before);
    if (after === before) throw new Error(`The edit of ${plugin}/${file} changed nothing`);
    fs.writeFileSync(target, after);
    return () => fs.writeFileSync(target, before);
  }
  async startHub(origins: string[] = []) {
    fs.mkdirSync(this.own, { recursive: true });
    fs.writeFileSync(path.join(this.home, "config.json"), JSON.stringify({ port: 0, origins }));
    const hub = spawn(process.execPath, [path.join(ROOT, "cli/main.ts"), "hub"], { env: { ...process.env, [envName("HOME")]: this.home, NODE_OPTIONS: "" }, stdio: ["ignore", "pipe", "pipe"] });
    this.#hub = hub;
    let printed = "";
    const port = await new Promise<string>((resolve, reject) => {
      hub.stderr.on("data", (chunk) => (printed += chunk));
      hub.stdout.on("data", (chunk) => { printed += chunk; const found = /127\.0\.0\.1:(\d+)/.exec(printed)?.[1]; if (found) resolve(found); });
      hub.on("exit", () => reject(new Error(`The hub stopped: ${printed}`)));
    });
    this.hubUrl = `http://127.0.0.1:${port}`;
    this.key = fs.readFileSync(path.join(this.home, "key"), "utf8");
  }
  ask = (route: string, init: RequestInit = {}) => fetch(`${this.hubUrl}${route}`, { ...init, headers: { authorization: `Bearer ${this.key}`, ...init.headers } });
  plugin = async (id: string) => ((await (await this.ask("/plugins")).json()) as import("../../shared/protocol.ts").PluginInfo[]).find((one) => one.id === id);
  async close() {
    const hub = this.#hub;
    if (hub && hub.exitCode === null) await new Promise((done) => { hub.once("exit", done); hub.kill(); });
    fs.rmSync(this.home, { recursive: true, force: true });
  }
}

/** T3 Code's page with the desk's plugins in it. */
export class T3Page {
  readonly page: Page;
  readonly url: string;
  constructor(page: Page, url: string) { this.page = page; this.url = url; }
  address = (thread: ThreadName) => `${this.url}/${world().environmentId}/${encodeURIComponent(world().threads[thread])}`;
  async open(thread: ThreadName) {
    await this.page.goto(this.address(thread));
    await this.page.locator("li[data-thread-item]").first().waitFor();
    // Marks this load of the page: it is gone if anything reloads the window.
    await this.page.evaluate(() => { (window as any).stillHere = true; });
  }
  stillHere = () => this.page.evaluate(() => (window as any).stillHere === true);
  isOpen = (thread: ThreadName) => decodeURIComponent(this.page.url()).endsWith(world().threads[thread]);
  entry = (id: string) => this.page.locator(`[data-plugin-entry="${id}"]`);
  frame = (place: "card" | "panel" | "page", id: string): FrameLocator => this.page.frameLocator(`[data-plugin-${place}="${id}"] iframe`);
  row = (thread: ThreadName) => this.page.locator(`li[data-thread-item$="${world().threads[thread]}"]`);
  /** The order of the threads in the sidebar, by their names here. */
  async order(): Promise<string[]> {
    const names = new Map(Object.entries(world().threads).map(([name, id]) => [id, name]));
    const ids = await this.page.locator("li[data-thread-item]").evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.threadItem ?? ""));
    return ids.map((id) => names.get(id.slice(id.indexOf(":") + 1)) ?? id);
  }
  /** T3 Code ignores a press on a row that moved less than half a second ago (Sidebar.shiftGuard.ts), so nobody opens the wrong one. */
  rowsRest = () => this.page.waitForTimeout(550);
  writingBox = () => this.page.locator("[data-chat-composer-form] [contenteditable=true]").first();
}

export const test = base.extend<{ desk: Desk; front: Front; t3: T3Page; plugins: string[]; thread: ThreadName }, { page_: string }>({
  /** test.use({ plugins: [...] }): what is in the user's folder before the hub starts. */
  plugins: [["inbox"], { option: true }],
  thread: ["card", { option: true }],
  storageState: async ({}, use) => use(world()?.state),
  desk: async ({}, use) => { const desk = new Desk(); await use(desk); await desk.close(); },
  front: async ({}, use) => { const front = await startFront(world().ours, world().port); await use(front); await front.close(); },
  t3: async ({ desk, front, page, plugins, thread }, use) => {
    if (plugins.includes("families")) {
      const { threads } = world();
      desk.data("families", "families.json", { Alpha: { lead: threads.alpha, members: [threads.alpha1, threads.alpha2, threads.alpha3] }, Beta: { lead: threads.beta, members: [threads.beta1, threads.beta2] } });
    }
    desk.add(...plugins);
    await desk.startHub([front.url]);
    front.connect({ hub: desk.hubUrl, key: desk.key });
    const t3 = new T3Page(page, front.url);
    await t3.open(thread);
    await use(t3);
  },
});
