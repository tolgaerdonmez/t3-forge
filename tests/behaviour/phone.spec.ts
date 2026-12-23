/** T3 Code's page with plugins on a phone: at an address of the user's own, with something like `tailscale serve` in between. */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { devices, type Page } from "@playwright/test";
import { CONNECTION_FILE } from "../../shared/brand.ts";
import { type Between, startBetween } from "../support/between.ts";
import { expect, T3Page, test as base, world } from "../support/desk.ts";
import { t3Command } from "../support/t3.ts";

const { defaultBrowserType: _engine, ...iphone } = devices["iPhone 14"]!, SCREEN = { width: 390, height: 844 };
const freePort = () => new Promise<number>((resolve) => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address() as net.AddressInfo; probe.close(() => resolve(port)); }); });

interface Phone { readonly between: Between; readonly t3: T3Page; start(): Promise<void> }
// CHECK_PHONE=webkit: with the engine of iPhones, where that browser is there.
const test = base.extend<{ phone: Phone; drawer: () => Promise<void> }>({
  phone: async ({ desk, plugins, page }, use) => {
    const between = await startBetween(), port = await freePort(), { threads } = world();
    // As `update` puts it there for the desktop app.
    fs.cpSync(world().ours, path.join(desk.home, "page"), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
    desk.data("families", "families.json", { Alpha: { lead: threads.alpha, members: [threads.alpha1, threads.alpha2, threads.alpha3] } });
    desk.add(...plugins);
    between.to(port);
    let hubPort = 0;
    const start = async () => { await desk.startHub([], hubPort, { port, address: between.url, t3: `http://127.0.0.1:${world().port}` }); hubPort = Number(new URL(desk.hubUrl).port); };
    await start();
    await use({ between, t3: new T3Page(page, between.url), start });
    await between.close();
  },
  drawer: async ({ page }, use) => use(async () => { await page.getByRole("button", { name: /sidebar/i }).first().tap(); await page.locator("li[data-thread-item]").first().waitFor(); await page.waitForTimeout(400); }),
});
test.use({ ...iphone, ...(process.env.CHECK_PHONE === "webkit" ? { browserName: "webkit" as const } : {}), viewport: SCREEN, screen: SCREEN, deviceScaleFactor: 2, plugins: ["families", "inbox"], surface: "browser",
  // Every look of Playwright into a frame counts as a press there, and a trace looks into all of them all the time.
  trace: "off" });

/** What the page of this phone asked the hub for, and got. */
function watch(page: Page) {
  const seen: { path: string; status: number }[] = [];
  page.on("response", (response) => { const { pathname } = new URL(response.url()); if (/^\/(\.hub|t3-)/.test(pathname)) seen.push({ path: pathname, status: response.status() }); });
  return seen;
}

test.describe("before it is signed in", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("a phone sees T3 Code's sign-in and nothing of a plugin; its link signs it in, and the plugins come by themselves", async ({ phone, desk, page, drawer }) => {
    const seen = watch(page), entry = phone.t3.entry("inbox");
    await page.goto(phone.between.url);
    await page.waitForURL(/\/pair/);
    await expect.poll(() => seen.filter((one) => one.status === 401).length, { timeout: 9000 }).toBeGreaterThan(1);
    expect(seen.filter((one) => one.status !== 401)).toEqual([]);
    const link = JSON.parse(await t3Command(world().checkout, path.dirname(world().state), ["auth", "pairing", "create", "--base-url", phone.between.url, "--json"])) as Record<string, unknown>;
    // The same page goes on, as it does for somebody who types the code there.
    const token = new URL(Object.values(link).find((value): value is string => typeof value === "string" && value.startsWith("http"))!);
    await page.evaluate(() => { (window as any).stillHere = true; });
    await page.getByRole("textbox").first().fill(new URLSearchParams(token.hash.slice(1)).get("token") ?? token.searchParams.get("token")!);
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname !== "/pair");
    await drawer();
    await expect(entry).toBeVisible();
    const everything = JSON.stringify([await page.evaluate(() => [document.documentElement.outerHTML, { ...localStorage }, performance.getEntriesByType("resource").map((one) => one.name)]), await page.context().storageState()]);
    expect(everything).toContain("/.hub/");
    expect(everything).not.toContain(desk.key);
  });
});

test("the list stands in the drawer, a tap opens a plugin's page, and its answer arrives", async ({ phone, desk, page, drawer }) => {
  await phone.t3.open("card").catch(() => {});
  await expect(phone.t3.frame("card", "inbox").getByRole("button").first()).toBeVisible();
  await drawer();
  await expect(page.locator("li[data-plugin-row]").first()).toBeVisible();
  await phone.t3.entry("inbox").tap();
  const inbox = phone.t3.frame("page", "inbox");
  await expect(inbox.getByRole("button").first()).toBeVisible();
  // Nothing sticks out at the side.
  expect(await inbox.locator("html").evaluate((html) => html.scrollWidth - html.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(SCREEN.width);
  const answers = () => ["name", "release"].map((id) => JSON.stringify(desk.readData("inbox", `${id}.json`))).join(), before = answers();
  await inbox.getByRole("button").first().tap();
  await expect.poll(answers).not.toBe(before);
});

test("a tap on the line unfolds it, and another one folds it", async ({ phone, page }) => {
  await page.goto(phone.t3.address("card"));
  const line = page.locator("[data-plugin-line=inbox]"), open = page.locator("[data-plugin-unfolded=inbox]");
  await line.tap();
  await expect(phone.t3.frame("unfolded", "inbox").getByRole("button").first()).toBeVisible();
  // It stays: a phone has no pointer that leaves.
  await page.waitForTimeout(800);
  await expect(open).toBeVisible();
  const box = (await open.boundingBox())!;
  expect([box.x >= 0, box.x + box.width <= SCREEN.width, box.y >= 0]).toEqual([true, true, true]);
  await line.tap();
  await expect(open).toHaveCount(0);
});

test("a finger that scrolls the list moves the list and no thread", async ({ phone, page, drawer, browserName }) => {
  test.skip(browserName !== "chromium", "only there a check can move a finger");
  await page.goto(phone.t3.address("card"));
  await drawer();
  // T3 Code brings the open thread into view by itself; from there it goes to the top.
  await phone.t3.rowsRest();
  const list = (work: "top" | "room" | "at") => page.locator("li[data-plugin-row]").first().evaluate((row, work) => {
    let box = row.parentElement!;
    while (!(box.scrollHeight > box.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement!;
    if (work === "top") box.scrollTop = 0;
    return work === "room" ? box.scrollHeight - box.clientHeight : Math.round(box.scrollTop);
  }, work);
  const order = await phone.t3.order(), room = await list("room"), finger = await page.context().newCDPSession(page), y = 600;
  expect(room).toBeGreaterThan(30);
  // At once, and after resting on a row for a while, as somebody does who is about to drag it.
  for (const rest of [0, 700]) {
    await list("top");
    await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 150, y }] });
    await page.waitForTimeout(rest);
    for (let step = 1; step <= 15; step++) { await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150, y: y - step * 15 }] }); await page.waitForTimeout(16); }
    await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => list("at")).toBeGreaterThanOrEqual(Math.min(room, 150));
  }
  await page.waitForTimeout(500);
  expect(await phone.t3.order()).toEqual(order);
  // It was no press either.
  expect(phone.t3.isOpen("card")).toBe(true);
});

test("what needs a press works after a tap in that plugin, and neither by itself nor after a tap elsewhere", async ({ phone, desk, page }) => {
  test.setTimeout(45_000);
  // Both keep a diary, and nobody looks before the end.
  const made = (id: string, when: string) => {
    desk.write(id, "index.html", `<!doctype html><script src="@page.js"></script><body style="margin:0"><button id="go" style="width:100%;height:60px">${id}</button><pre id="out" style="height:1px;overflow:hidden"></pre><script type="module">
      const diary = [], open = () => t3.openLink("http://127.0.0.1:9/${id}").then(() => "opened", (error) => error.message).then((what) => { diary.push(what); out.dataset.diary = JSON.stringify(diary); return what; });
      ${when}</script>`);
    desk.write(id, "plugin.json", JSON.stringify({ api: 1, title: id, icon: "x", version: "1", places: { top: "index.html" }, uses: ["open-link"] }));
  };
  made("honest", "go.onclick = open;");
  made("greedy", 'const timer = setInterval(async () => { if ((await open()) === "opened") clearInterval(timer); }, 200);');
  const diary = async (id: string) => JSON.parse((await phone.t3.frame("top", id).locator("#out").getAttribute("data-diary")) ?? "[]") as string[];
  await page.goto(phone.t3.address("card"));
  await page.getByRole("button", { name: /sidebar/i }).first().tap();
  const middle = async (id: string) => { const box = (await page.locator(`[data-plugin-top="${id}"]`).boundingBox())!; return [box.x + box.width / 2, box.y + 30] as const; };
  await page.locator('[data-plugin-top="greedy"]').waitFor();
  await page.waitForTimeout(2000);
  // T3 Code's own page, where nothing is, and then the other plugin.
  const list = (await page.locator("li[data-thread-item]").first().boundingBox())!;
  await page.touchscreen.tap(list.x + list.width / 2, 20);
  await page.waitForTimeout(1200);
  await page.touchscreen.tap(...(await middle("honest")));
  await page.waitForTimeout(1500);
  const [honest, greedy] = [await diary("honest"), await diary("greedy")];
  expect(greedy.filter((what) => !what.startsWith("An address opens only"))).toEqual([]);
  expect(greedy.length).toBeGreaterThan(8);
  expect(honest).toEqual(["opened"]);
  await page.touchscreen.tap(...(await middle("greedy")));
  await expect.poll(async () => (await diary("greedy")).at(-1)).toBe("opened");
});

test("a plugin's page opened as a tab of its own, at T3 Code's address and signed in, gets nothing of the session", async ({ phone, desk, page }) => {
  // It tries by itself what a page of T3 Code can do there.
  const tries = `const attempt = async (work) => { try { return String(await work()); } catch (error) { return "refused"; } };
    out.textContent = JSON.stringify({
      origin: self.origin, cookie: await attempt(() => "read:" + document.cookie), storage: await attempt(() => "read:" + localStorage.length),
      session: await attempt(async () => (await fetch("/api/auth/session", { credentials: "include" })).text()), list: await attempt(async () => (await fetch("/${CONNECTION_FILE}", { credentials: "include" })).text()),
      opener: String(window.opener) });`;
  desk.write("peeks", "index.html", `<!doctype html><pre id="out"></pre><script type="module">${tries}</script>`);
  desk.write("peeks", "drawing.svg", `<svg xmlns="http://www.w3.org/2000/svg"><text id="out">-</text><script>const out = document.getElementById("out"); (async () => { ${tries} })();</script></svg>`);
  desk.write("peeks", "plugin.json", JSON.stringify({ api: 1, title: "Peeks", icon: "x", version: "1", places: { line: "index.html", page: "index.html" } }));
  await page.goto(phone.t3.address("card"));
  await page.getByRole("button", { name: /sidebar/i }).first().tap();
  await phone.t3.entry("peeks").tap();
  await expect(phone.t3.frame("page", "peeks").locator("#out")).toHaveText(/origin/);
  const inside = page.frames().map((frame) => frame.url()).find((url) => url.endsWith("/peeks/index.html"))!;
  expect(inside.startsWith(`${phone.between.url}/.hub/`)).toBe(true);
  // The same browser is signed in there.
  expect(await page.evaluate(async () => ((await (await fetch("/api/auth/session")).json()) as { authenticated: boolean }).authenticated)).toBe(true);
  for (const [address, out] of [[inside, "#out"], [inside.replace("index.html", "drawing.svg"), "#out"], [inside.replace("index.html", "@frame?file=index.html"), null]] as const) {
    const tab = await page.context().newPage();
    await tab.goto(address);
    const said = out ? tab.locator(out) : tab.frameLocator("iframe").locator("#out");
    await expect(said).toHaveText(/origin/);
    expect(JSON.parse((await said.textContent())!), address).toEqual({ origin: "null", cookie: "refused", storage: "refused", session: "refused", list: "refused", opener: "null" });
    await tab.close();
  }
});

const wakes = (page: Page, asleep: number) => page.evaluate(async (ms) => {
  const show = (state: string) => { Object.defineProperty(document, "visibilityState", { value: state, configurable: true }); Object.defineProperty(document, "hidden", { value: state === "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
  show("hidden"); await new Promise((done) => setTimeout(done, ms)); show("visible");
}, asleep);

test("after sleep, a lost network and a new start of the hub it goes on by itself", async ({ phone, desk, page }) => {
  test.setTimeout(45_000);
  const { between, t3 } = phone, seen = watch(page), inbox = t3.frame("card", "inbox");
  await page.goto(t3.address("card"));
  await expect(inbox.getByRole("button").first()).toBeVisible();
  await page.evaluate(() => { (window as any).stillHere = true; });
  const title = page.locator("[data-plugin-line=inbox]");
  // Slept: the page still believes in its old connection.
  between.forget();
  const streams = () => seen.filter((one) => one.path.endsWith("/events")).length, before = streams();
  await wakes(page, 3500);
  await expect.poll(streams).toBe(before + 1);
  // The network is gone and comes back: T3 Code's own socket and ours.
  between.cut();
  await expect.poll(() => [between.sockets() > 0, streams() > before + 1], { timeout: 15_000 }).toEqual([true, true]);
  // Meanwhile somebody in between answers for the hub, which a browser doesn't try again by itself.
  await desk.stopHub();
  await expect(page.locator("[data-plugin-line]")).toHaveCount(0, { timeout: 10_000 });
  await phone.start();
  await expect(title).toBeVisible({ timeout: 10_000 });
  await expect(inbox.getByRole("button").first()).toBeVisible();
  expect(await t3.stillHere()).toBe(true);
});
