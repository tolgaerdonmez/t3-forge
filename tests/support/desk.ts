/** One check's own world: a user folder with mods, a hub, and T3 Code's page beside them. Nothing is shared but the test server. */
import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { _electron, expect as baseExpect, test as base, type FrameLocator, type Locator, type Page } from "@playwright/test";
import { ROOT } from "../../cli/run.ts";
import { Home } from "../../hub/home.ts";
import { envName } from "../../shared/brand.ts";
import type { DesktopApp } from "./desktop/app.ts";
import { type Front, openFolder, startFront } from "./front.ts";
import { NO_OPEN, OPENED, triedToOpen } from "./no-open.ts";
import { type T3, type ThreadName, WITH_PARENT } from "./t3.ts";
export { triedToOpen };

/**
 * An edited mod gets a new frame. When that happens in the moment Playwright looks into the old one, it takes the
 * frame's end for the page's and stops waiting, so these look again.
 */
const again = (name: "toHaveText" | "toContainText" | "toHaveValue" | "toBeVisible" | "toHaveCount") => async function (this: { isNot: boolean }, locator: Locator, ...args: unknown[]) {
  for (const end = Date.now() + 6000; ; ) {
    const expected = this.isNot ? baseExpect(locator).not : baseExpect(locator);
    try { await (expected[name] as (...args: unknown[]) => Promise<void>)(...args); return { pass: !this.isNot, message: () => name }; }
    catch (error) {
      if (error instanceof Error && String(error).includes("has been closed") && !locator.page().isClosed() && Date.now() < end) continue;
      // The place to show is the one in the check.
      if (error instanceof Error && error.stack) error.stack = error.stack.split("\n").filter((line) => !line.includes(import.meta.filename)).join("\n");
      throw error;
    }
  }
};
export const expect = baseExpect.extend({ toHaveText: again("toHaveText"), toContainText: again("toContainText"), toHaveValue: again("toHaveValue"), toBeVisible: again("toBeVisible"), toHaveCount: again("toHaveCount") }) as typeof baseExpect;
export interface World extends T3 { readonly state: string; readonly ours: string; readonly plain: string; readonly checkout: string; /** The test server's server state folder, with its keybindings.json. */ readonly t3Home: string; readonly desktop: (DesktopApp & { readonly token: string }) | null }
export const world = (): World => JSON.parse(process.env.CHECK_WORLD ?? "null") as World;

export const SAMPLES = path.join(ROOT, "mods");
export class Desk {
  readonly home = fs.mkdtempSync(path.join(os.tmpdir(), "desk-"));
  readonly own = path.join(this.home, "own");
  hubUrl = "";
  key = "";
  proof = "";
  #hub: ChildProcess | null = null;

  /** Puts samples into the user's folder, with their sample data unless there is other. */
  add(...ids: string[]) {
    for (const id of ids) {
      const folder = path.join(SAMPLES, id), sample = path.join(folder, "sample/data"), data = path.join(this.home, "data", id);
      if (fs.existsSync(sample) && !fs.existsSync(data)) fs.cpSync(sample, data, { recursive: true });
      fs.cpSync(folder, path.join(this.own, id), { recursive: true });
    }
    return this;
  }
  data(mod: string, file: string, value: unknown) {
    const target = path.join(this.home, "data", mod, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof value === "string" ? value : JSON.stringify(value));
  }
  readData = (mod: string, file: string) => JSON.parse(fs.readFileSync(path.join(this.home, "data", mod, file), "utf8"));
  write(mod: string, file: string, text: string) {
    fs.mkdirSync(path.join(this.own, mod), { recursive: true });
    fs.writeFileSync(path.join(this.own, mod, file), text);
  }
  edit(mod: string, file: string, change: (text: string) => string) {
    const target = path.join(this.own, mod, file), before = fs.readFileSync(target, "utf8"), after = change(before);
    if (after === before) throw new Error(`The edit of ${mod}/${file} changed nothing`);
    fs.writeFileSync(target, after);
    return () => fs.writeFileSync(target, before);
  }
  /** `port`: the same as before, after a stop. `web`: the page for browsers. */
  async startHub(origins: string[] = [], port = 0, web: { port: number; address: string; t3: string } | null = null) {
    fs.mkdirSync(this.own, { recursive: true });
    fs.writeFileSync(path.join(this.home, "config.json"), JSON.stringify({ port, origins, web }));
    const hub = spawn(process.execPath, ["--import", WITH_PARENT, path.join(ROOT, "cli/main.ts"), "hub"], { env: { ...process.env, [envName("HOME")]: this.home, NODE_OPTIONS: "" }, stdio: ["pipe", "pipe", "pipe"] });
    this.#hub = hub;
    let printed = "";
    const at = await new Promise<string>((resolve, reject) => {
      hub.stderr.on("data", (chunk) => (printed += chunk));
      hub.stdout.on("data", (chunk) => { printed += chunk; const found = /127\.0\.0\.1:(\d+)/.exec(printed)?.[1]; if (found) resolve(found); });
      hub.on("exit", () => reject(new Error(`The hub stopped: ${printed}`)));
    });
    this.hubUrl = `http://127.0.0.1:${at}`;
    this.key = fs.readFileSync(path.join(this.home, "key"), "utf8");
    this.proof = new Home(this.home).proof();
  }
  ask = (route: string, init: RequestInit = {}) => fetch(`${this.hubUrl}${route}`, { ...init, headers: { authorization: `Bearer ${this.key}`, ...init.headers } });
  mod = async (id: string) => ((await (await this.ask("/mods")).json()) as import("../../shared/protocol.ts").ModInfo[]).find((one) => one.id === id);
  /** What a function of its server part gives back. */
  async call(id: string, name: string): Promise<unknown> { return ((await (await this.ask(`${(await this.mod(id))!.base}/@call/${name}`, { method: "POST" })).json()) as { value: unknown }).value; }
  /** The hub stands still, as on a computer that has too much to do, until the function it gives back is called. */
  freezeHub() { const hub = this.#hub!; hub.kill("SIGSTOP"); return () => void hub.kill("SIGCONT"); }
  async stopHub() {
    const hub = this.#hub;
    if (hub && hub.exitCode === null) await new Promise((done) => { hub.once("exit", done); hub.kill(); });
  }
  async close() {
    await this.stopHub();
    fs.rmSync(this.home, { recursive: true, force: true });
  }
}

/**
 * A mod's page has its content a moment before the browser has drawn it, and until then a press on it reaches only
 * T3 Code's page. Nobody presses what isn't to be seen yet, but Playwright does. So a press in a frame waits until the
 * pointer is felt in there. Where that never happens, the press goes its usual way and the check says what it says.
 */
async function drawn(locator: Locator, timeout: number) {
  const isFelt = () => locator.evaluate(() => {
    const view = window as Window & { isFelt?: boolean };
    if (view.isFelt === undefined) { view.isFelt = window === top; for (const type of ["pointermove", "pointerdown"]) addEventListener(type, () => { view.isFelt = true; }, true); }
    return view.isFelt;
  }, undefined, { timeout });
  if (await isFelt()) return;
  await locator.scrollIntoViewIfNeeded({ timeout });
  for (const end = Date.now() + Math.min(timeout, 4000); Date.now() < end; await locator.page().waitForTimeout(30)) {
    const box = await locator.boundingBox({ timeout });
    // Back and forth: a pointer that stands still tells nobody.
    if (box) for (const step of [0, 1]) await locator.page().mouse.move(box.x + box.width / 2 + step, box.y + box.height / 2);
    if (await isFelt()) return;
  }
}
const press = <Options extends { timeout?: number }>(own: (options?: Options) => Promise<void>) => async function (this: Locator, options?: Options) {
  // Its page may load again meanwhile. The press itself knows how to deal with that.
  await drawn(this, options?.timeout ?? 6000).catch(() => {});
  return own.call(this, options);
};
let isPatched = false;
function pressLikeReaders(page: Page) {
  if (isPatched) return;
  isPatched = true;
  const all = Object.getPrototypeOf(page.locator("html")) as Locator;
  all.click = press(all.click); all.dblclick = press(all.dblclick); all.tap = press(all.tap);
}

/** T3 Code's page with the desk's mods in it. */
export class T3Page {
  readonly page: Page;
  readonly url: string;
  constructor(page: Page, url: string) { this.page = page; this.url = url; pressLikeReaders(page); }
  /** The desktop app keeps its routes behind a "#". */
  at = (route: string) => `${this.url}${this.url.startsWith("http") ? "" : "/#"}${route}`;
  address = (thread: ThreadName) => this.at(`/${world().environmentId}/${encodeURIComponent(world().threads[thread])}`);
  async open(thread: ThreadName) {
    await this.page.goto(this.address(thread));
    await this.page.locator("li[data-thread-item]").first().waitFor();
    // Marks this load of the page: it is gone if anything reloads the window.
    await this.page.evaluate(() => { (window as any).stillHere = true; });
  }
  stillHere = () => this.page.evaluate(() => (window as any).stillHere === true);
  isOpen = (thread: ThreadName) => decodeURIComponent(this.page.url()).endsWith(world().threads[thread]);
  entry = (id: string) => this.page.locator(`[data-mod-entry="${id}"]`);
  /** By the menu of its button, like T3 Code's own menus: with the right mouse button. */
  async openIn(id: string, where: "in the panel" | "in a window" | "as a page") {
    await this.entry(id).click({ button: "right" });
    await this.page.getByRole("menuitem", { name: `Open ${where}`, exact: true }).click();
  }
  frame = (place: "card" | "panel" | "page" | "modal" | "unfolded" | "top", id: string): FrameLocator => this.page.frameLocator(`[data-mod-${place}="${id}"] iframe`).frameLocator("iframe");
  row = (thread: ThreadName) => this.page.locator(`li[data-thread-item$="${world().threads[thread]}"]`);
  /** The order of the threads in the sidebar, by their names here. */
  async order(): Promise<string[]> {
    const names = new Map(Object.entries(world().threads).map(([name, id]) => [id, name]));
    const ids = await this.page.locator("li[data-thread-item]").evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.threadItem ?? ""));
    return ids.map((id) => names.get(id.slice(id.indexOf(":") + 1)) ?? id);
  }
  /** T3 Code ignores a press on a row that moved less than half a second ago (Sidebar.shiftGuard.ts), so nobody opens the wrong one. */
  rowsRest = () => this.page.evaluate(() => new Promise<void>((resolve) => {
    let last = "", since = performance.now(), looks = 0;
    const end = since + 6000, look = setInterval(() => {
      const now = [...document.querySelectorAll("li[data-thread-item]")].map((row) => `${(row as HTMLElement).dataset.threadItem} ${Math.round(row.getBoundingClientRect().y)}`).join();
      if (now !== last) { last = now; since = performance.now(); looks = 0; }
      // Looks count, too: while a busy page stands still nothing moves either.
      if ((++looks > 20 && performance.now() - since > 550) || performance.now() > end) { clearInterval(look); resolve(); }
    }, 25);
  }));
  /** T3 Code's filter button beside the search. */
  filter = () => this.page.locator("[data-mod-filter] button").first();
  /** The list mod's part of what opens there. */
  menus = () => this.page.locator("[data-mod-controls]");
  async openMenus() { if ((await this.menus().count()) === 0) await this.filter().click(); await this.menus().waitFor(); }
  /** One of its lines: what it is about, and what is chosen. */
  menu = (label: string) => this.menus().getByRole("button", { name: new RegExp(`^${label}: `) });
  async choose(label: string, option: string) {
    await this.openMenus();
    if ((await this.menu(label).getAttribute("aria-expanded")) !== "true") await this.menu(label).click();
    await this.menus().getByRole("radiogroup", { name: label, exact: true }).getByText(option, { exact: true }).click();
    await this.page.keyboard.press("Escape");
    await expect(this.menus()).toHaveCount(0);
  }
  /** The window in the middle opens with a movement. Until it stands, a press on the mod's page in it reaches only T3 Code's; no hand is that fast. */
  async windowStands() {
    const modal = this.page.locator("[data-mod-modal]"), place = async () => JSON.stringify([await modal.boundingBox(), await modal.evaluate((element) => element.getAnimations({ subtree: true }).length)]);
    await modal.waitFor();
    await expect.poll(async () => { const before = await place(); await this.page.waitForTimeout(100); return before === (await place()) && before.endsWith(",0]"); }).toBe(true);
  }
  /** The keys go to a new window's page a moment after its content is there. Waits until one is heard in there. */
  async hearsKeys(place: Parameters<T3Page["frame"]>[0], id: string) {
    const inside = this.frame(place, id).locator("html");
    await inside.evaluate(() => addEventListener("keydown", () => { (window as any).hasHeard = true; }, true));
    // A key that does nothing by itself.
    await expect.poll(async () => { await this.page.keyboard.press("Shift"); return inside.evaluate(() => (window as any).hasHeard === true); }, { intervals: [50] }).toBe(true);
  }
  /** Presses it, and gives back what would have been copied. Never the computer's own clipboard: somebody may be using it. */
  async copies(button: Locator): Promise<string> {
    await this.page.evaluate(() => { navigator.clipboard.writeText = async (text) => { (window as any).copied = text; }; });
    await button.click();
    await expect(button).toHaveText("Copied");
    return this.page.evaluate(() => (window as any).copied as string);
  }
  writingBox = () => this.page.locator("[data-chat-composer-form] [contenteditable=true]").first();
}

/** The page in the desktop app's window, with a user folder of its own. */
async function openDesktop(folder: string, viewport: { width: number; height: number } | null) {
  const { desktop, port } = world(), own = fs.mkdtempSync(path.join(os.tmpdir(), "desktop-"));
  if (!desktop) throw new Error("The desktop app isn't ready");
  // How a Linux program finds the screen.
  const screen = Object.fromEntries(["DISPLAY", "XAUTHORITY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR"].flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]!]])));
  const app = await _electron.launch({
    executablePath: desktop.electron, cwd: own,
    // Many Linuxes let Electron's own sandbox start only after setup as root; the page's frames are kept in either way.
    // Containers have little shared memory. Playwright does the same with its own browser.
    args: [desktop.main, `--user-data-dir=${own}`, "--use-mock-keychain", ...(process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : [])],
    env: { PATH: `${NO_OPEN}:/usr/bin:/bin`, CHECK_OPENED: OPENED, HOME: own, LANG: "en_US.UTF-8", ...screen, CHECK_DESKTOP: JSON.stringify({ page: folder, preload: desktop.preload, server: `http://127.0.0.1:${port}`, token: desktop.token }) },
  });
  const page = await app.firstWindow();
  if (viewport) await page.setViewportSize(viewport);
  return { page, close: async () => { await app.close(); fs.rmSync(own, { recursive: true, force: true }); } };
}

export type Surface = "browser" | "desktop";
export const test = base.extend<{ desk: Desk; front: Front; t3: T3Page; mods: string[]; thread: ThreadName; surface: Surface; nothingOpened: void }, { ownFolder: () => string }>({
  /** Where T3 Code's page stands: a browser, or the window of its desktop app. */
  surface: ["browser", { option: true }],
  /** test.use({ mods: [...] }): what is in the user's folder before the hub starts. */
  mods: [["inbox"], { option: true }],
  thread: ["card", { option: true }],
  nothingOpened: [async ({}, use) => { triedToOpen(); await use(); baseExpect(triedToOpen(), "opened outside the test's browser").toEqual([]); }, { auto: true }],
  storageState: async ({}, use) => use(world()?.state),
  desk: async ({ nothingOpened: _first }, use) => { const desk = new Desk(); await use(desk); await desk.close(); },
  // One page for all checks of a worker: these are thousands of files.
  ownFolder: [async ({}, use) => {
    let folder = "";
    await use(() => { if (!folder) fs.cpSync(world().ours, (folder = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "page-"))), "page")), { recursive: true, mode: fs.constants.COPYFILE_FICLONE }); return folder; });
    if (folder) fs.rmSync(path.dirname(folder), { recursive: true, force: true });
  }, { scope: "worker" }],
  front: async ({ surface, ownFolder }, use) => { const front = surface === "desktop" ? openFolder(ownFolder()) : await startFront(world().ours, world().port); await use(front); await front.close(); },
  page: async ({ page, surface, front, viewport }, use) => {
    if (surface === "browser") return use(page);
    const desktop = await openDesktop(front.folder, viewport);
    await use(desktop.page);
    await desktop.close();
  },
  t3: async ({ desk, front, page, mods, thread }, use) => {
    if (mods.includes("families")) {
      const { threads } = world();
      desk.data("families", "families.json", { Alpha: { lead: threads.alpha, members: [threads.alpha1, threads.alpha2, threads.alpha3] }, Beta: { lead: threads.beta, members: [threads.beta1, threads.beta2] } });
    }
    desk.add(...mods);
    await desk.startHub(front.origins);
    front.connect({ hub: desk.hubUrl, key: desk.key, proof: desk.proof });
    const t3 = new T3Page(page, front.url);
    await t3.open(thread);
    await use(t3);
  },
});
