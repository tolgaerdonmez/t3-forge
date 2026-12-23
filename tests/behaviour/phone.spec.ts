/** T3 Code's page with mods on a phone: at an address of the user's own, with something like `tailscale serve` in between. */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { devices, type Page } from "@playwright/test";
import { CONNECTION_FILE } from "../../shared/brand.ts";
import { type Between, startBetween } from "../support/between.ts";
import { type Desk, expect, T3Page, test as base, world } from "../support/desk.ts";
import { t3Command } from "../support/t3.ts";

const { defaultBrowserType: _engine, ...iphone } = devices["iPhone 14"]!, SCREEN = { width: 390, height: 844 };
const freePort = () => new Promise<number>((resolve) => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address() as net.AddressInfo; probe.close(() => resolve(port)); }); });

interface Phone { readonly between: Between; readonly t3: T3Page; start(): Promise<void> }
// CHECK_PHONE=webkit: with the engine of iPhones, where that browser is there.
const test = base.extend<{ phone: Phone; drawer: () => Promise<void> }>({
  phone: async ({ desk, mods, page }, use) => {
    const between = await startBetween(), port = await freePort(), { threads } = world();
    // As `update` puts it there for the desktop app.
    fs.cpSync(world().ours, path.join(desk.home, "page"), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
    desk.data("families", "families.json", { Alpha: { lead: threads.alpha, members: [threads.alpha1, threads.alpha2, threads.alpha3] } });
    desk.add(...mods);
    between.to(port);
    let hubPort = 0;
    const start = async () => { await desk.startHub([], hubPort, { port, address: between.url, t3: `http://127.0.0.1:${world().port}` }); hubPort = Number(new URL(desk.hubUrl).port); };
    await start();
    await use({ between, t3: new T3Page(page, between.url), start });
    await between.close();
  },
  drawer: async ({ page }, use) => use(async () => { await page.getByRole("button", { name: /sidebar/i }).first().tap(); await page.locator("li[data-thread-item]").first().waitFor(); await page.waitForTimeout(400); }),
});
test.use({ ...iphone, ...(process.env.CHECK_PHONE === "webkit" ? { browserName: "webkit" as const } : {}), viewport: SCREEN, screen: SCREEN, deviceScaleFactor: 2, mods: ["families", "inbox"], surface: "browser",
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
  test("a phone sees T3 Code's sign-in and nothing of a mod; its link signs it in, and the mods come by themselves", async ({ phone, desk, page, drawer }) => {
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

test("the list stands in the drawer, a tap opens a mod's page, and its answer arrives", async ({ phone, desk, page, drawer }) => {
  await phone.t3.open("card").catch(() => {});
  await expect(phone.t3.frame("card", "inbox").getByRole("button").first()).toBeVisible();
  await drawer();
  await expect(page.locator("li[data-mod-row]").first()).toBeVisible();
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
  const line = page.locator("[data-mod-line=inbox]"), open = page.locator("[data-mod-unfolded=inbox]");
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
  const list = (work: "top" | "room" | "at") => page.locator("li[data-mod-row]").first().evaluate((row, work) => {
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

test("what needs a press works after a tap in that mod, and neither by itself nor after a tap elsewhere", async ({ phone, desk, page }) => {
  test.setTimeout(45_000);
  // Both keep a diary, and nobody looks before the end.
  const made = (id: string, when: string) => {
    desk.write(id, "index.html", `<!doctype html><script src="@page.js"></script><body style="margin:0"><button id="go" style="width:100%;height:60px">${id}</button><pre id="out" style="height:1px;overflow:hidden"></pre><script type="module">
      const diary = [], open = () => t3.openLink("http://127.0.0.1:9/${id}").then(() => "opened", (error) => error.message).then((what) => { diary.push(what); out.dataset.diary = JSON.stringify(diary); return what; });
      ${when}</script>`);
    desk.write(id, "mod.json", JSON.stringify({ api: 1, title: id, icon: "x", version: "1", places: { top: "index.html" }, uses: ["open-link"] }));
  };
  made("honest", "go.onclick = open;");
  made("greedy", 'const timer = setInterval(async () => { if ((await open()) === "opened") clearInterval(timer); }, 200);');
  const diary = async (id: string) => JSON.parse((await phone.t3.frame("top", id).locator("#out").getAttribute("data-diary")) ?? "[]") as string[];
  // What it opens stays as a tab in its thread, for every check that comes later.
  await page.goto(phone.t3.address("libraries"));
  await page.getByRole("button", { name: /sidebar/i }).first().tap();
  const middle = async (id: string) => { const box = (await page.locator(`[data-mod-top="${id}"]`).boundingBox())!; return [box.x + box.width / 2, box.y + 30] as const; };
  await page.locator('[data-mod-top="greedy"]').waitFor();
  await page.waitForTimeout(2000);
  // T3 Code's own page, where nothing is, and then the other mod.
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

test("a mod's page opened as a tab of its own, at T3 Code's address and signed in, gets nothing of the session", async ({ phone, desk, page }) => {
  // It tries by itself what a page of T3 Code can do there.
  const tries = `const attempt = async (work) => { try { return String(await work()); } catch (error) { return "refused"; } };
    out.textContent = JSON.stringify({
      origin: self.origin, cookie: await attempt(() => "read:" + document.cookie), storage: await attempt(() => "read:" + localStorage.length),
      session: await attempt(async () => (await fetch("/api/auth/session", { credentials: "include" })).text()), list: await attempt(async () => (await fetch("/${CONNECTION_FILE}", { credentials: "include" })).text()),
      opener: String(window.opener) });`;
  desk.write("peeks", "index.html", `<!doctype html><pre id="out"></pre><script type="module">${tries}</script>`);
  desk.write("peeks", "drawing.svg", `<svg xmlns="http://www.w3.org/2000/svg"><text id="out">-</text><script>const out = document.getElementById("out"); (async () => { ${tries} })();</script></svg>`);
  desk.write("peeks", "mod.json", JSON.stringify({ api: 1, title: "Peeks", icon: "x", version: "1", places: { line: "index.html", page: "index.html" } }));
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
  const title = page.locator("[data-mod-line=inbox]");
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
  await expect(page.locator("[data-mod-line]")).toHaveCount(0, { timeout: 10_000 });
  await phone.start();
  await expect(title).toBeVisible({ timeout: 10_000 });
  await expect(inbox.getByRole("button").first()).toBeVisible();
  expect(await t3.stillHere()).toBe(true);
});

test.describe("a mod with a page for the start", () => {
  test.use({ mods: ["families", "inbox"] });
  const START = `<!doctype html><script src="@page.js"></script><button id="go">Alpha</button><button id="other">Inbox</button><pre id="out"></pre><script type="module">
    go.onclick = () => t3.threads.list().then((all) => t3.threads.open(all.find((one) => one.title === "Alpha lead")));
    other.onclick = () => t3.threads.list().then((all) => t3.open("page", { mod: "inbox", thread: all[0], entry: "a-question" })).catch((error) => { out.textContent = error.message; });
  </script>`;
  const made = (desk: Desk) => {
    desk.write("home", "index.html", START);
    desk.write("home", "mod.json", JSON.stringify({ api: 1, title: "Home", icon: "bot", version: "1", places: { start: "index.html" }, uses: ["threads", "open-thread", "open-mods"] }));
  };
  const button = (page: Page) => page.locator("[data-mod-start=home]"), shown = (page: Page) => page.locator("[data-mod-page=home]");
  const back = (page: Page) => page.evaluate(() => history.back());

  test("it comes first, its button leads there from a thread and back, and a link to a thread shows the thread", async ({ phone, desk, page }) => {
    made(desk);
    await page.goto(phone.between.url);
    await expect(shown(page)).toBeVisible();
    const home = phone.t3.frame("page", "home");
    await home.locator("#go").tap();
    await expect.poll(() => phone.t3.isOpen("alpha")).toBe(true);
    await expect(shown(page)).toHaveCount(0);
    // One press from here, and back again.
    const place = (await button(page).boundingBox())!, sidebar = (await page.getByRole("button", { name: "Toggle main sidebar" }).boundingBox())!, title = await page.locator("header").first().evaluate((bar) => parseFloat(getComputedStyle(bar).paddingLeft));
    expect(place.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width);
    expect(title).toBeGreaterThanOrEqual(place.x + place.width);
    await button(page).tap();
    await expect(shown(page)).toBeVisible();
    await button(page).tap();
    await expect(shown(page)).toHaveCount(0);
    expect(phone.t3.isOpen("alpha")).toBe(true);
    // Its way back leads to it.
    await back(page); await back(page); await back(page);
    await expect(shown(page)).toBeVisible();
    await home.locator("#other").tap();
    await expect(page.locator("[data-mod-page=inbox]")).toBeVisible();
    await back(page);
    await expect(shown(page)).toBeVisible();
    // A link somebody pressed, in a window that was never here.
    const other = await page.context().newPage();
    await other.goto(phone.t3.address("card"));
    await expect(button(other)).toBeVisible();
    await expect(shown(other)).toHaveCount(0);
  });

  test("it comes on every opening; a mod's page and a link stay; and without the hub T3 Code is there", async ({ phone, desk, page }) => {
    made(desk);
    await page.goto(phone.t3.address("card"));
    await expect(button(page)).toBeVisible();
    await expect(shown(page)).toHaveCount(0);
    // The phone threw the page away and loads it again.
    await page.reload();
    await expect(shown(page)).toBeVisible();
    await phone.t3.frame("page", "home").locator("#go").tap();
    await expect.poll(() => phone.t3.isOpen("alpha")).toBe(true);
    /** Another app for so many seconds, with the page kept alive. */
    const away = (seconds: number) => page.evaluate((seconds) => {
      const see = (state: string) => { Object.defineProperty(document, "visibilityState", { value: state, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, now = Date.now;
      see("hidden");
      Date.now = () => now() + seconds * 1000;
      see("visible");
      Date.now = now;
    }, seconds);
    await away(20);
    await page.waitForTimeout(300);
    await expect(shown(page)).toHaveCount(0);
    await away(70);
    await expect(shown(page)).toBeVisible();
    // The chat is one step back.
    await back(page);
    await expect(shown(page)).toHaveCount(0);
    expect(phone.t3.isOpen("alpha")).toBe(true);
    await button(page).tap();
    await phone.t3.frame("page", "home").locator("#other").tap();
    await expect(page.locator("[data-mod-page=inbox]")).toBeVisible();
    await away(70);
    await page.waitForTimeout(300);
    await expect(page.locator("[data-mod-page=inbox]")).toBeVisible();
    // A link to another thread, in the same window.
    await page.goto(phone.t3.address("notes"));
    await expect(button(page)).toBeVisible();
    await expect(shown(page)).toHaveCount(0);
    await desk.stopHub();
    // Its page comes from the hub, too; what is asked here is the time without an answer, so only the mods are gone.
    await phone.start();
    await page.route(/\/mods$/, (route) => route.abort());
    await page.reload();
    await expect(page.locator("[data-chat-composer-form]")).toBeVisible({ timeout: 9000 });
  });

  test("another one that comes later doesn't take its place, until the reader says so", async ({ phone, desk, page, drawer }) => {
    const all = page.locator("[data-mods-page]"), row = (id: string) => all.locator(`[data-mod-switch="own/${id}"]`);
    made(desk);
    await page.goto(phone.between.url);
    await expect(shown(page)).toBeVisible();
    desk.write("a-porch", "index.html", "<p>Porch");
    desk.write("a-porch", "mod.json", JSON.stringify({ api: 1, title: "Porch", icon: "bot", version: "1", places: { start: "index.html" } }));
    await drawer();
    await expect(phone.t3.entry("a-porch")).toBeVisible();
    await page.reload();
    await expect(shown(page)).toBeVisible();
    await drawer();
    await page.getByRole("button", { name: "Settings", exact: true }).tap();
    await page.locator("[data-mods-entry]").tap();
    await expect(row("a-porch")).toContainText("“Home” is what a phone shows first.");
    await row("a-porch").getByRole("button", { name: "Use this one" }).tap();
    await expect(row("home")).toContainText("“Porch” is what a phone shows first.");
    await page.reload();
    await expect(page.locator("[data-mod-page=a-porch]")).toBeVisible();
  });

  // In WebKit only with --trace off: there the recorder's looks count as presses.
  test("it opens another mod after a press in it, and never by itself", async ({ phone, desk, page }) => {
    // Its server part keeps the diary, so nobody looks into the page.
    desk.write("home", "index.html", `<!doctype html><script src="@page.js"></script><body style="margin:0"><button id="go" style="width:100%;height:300px">Open</button><script type="module">
      const open = (when) => t3.open("page", { mod: "nobody" }).catch((error) => t3.call("note", when + ": " + error.message));
      for (const ms of [0, 500, 1500]) setTimeout(open, ms, "alone");
      go.onclick = () => open("pressed");</script>`);
    desk.write("home", "server.js", 'import fs from "node:fs"; export default ({ dataDir }) => ({ note(what) { fs.appendFileSync(dataDir + "/notes.txt", what + "\\n"); } });');
    desk.write("home", "mod.json", JSON.stringify({ api: 1, title: "Home", icon: "bot", version: "1", places: { start: "index.html" }, server: "server.js", uses: ["open-mods"] }));
    const notes = () => { try { return fs.readFileSync(path.join(desk.home, "data/home/notes.txt"), "utf8").trim().split("\n"); } catch { return []; } };
    await page.goto(phone.between.url);
    await expect.poll(() => notes().length, { timeout: 9000 }).toBe(3);
    expect(new Set(notes())).toEqual(new Set(["alone: Another mod opens only after the reader pressed something in this one"]));
    await page.touchscreen.tap(195, 200);
    await expect.poll(() => notes().at(-1)).toBe("pressed: There is no such mod, or it is off");
  });

  test("on a computer there is nothing of it", async ({ phone, desk, page }) => {
    made(desk);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(phone.between.url);
    await expect(phone.t3.entry("inbox")).toBeVisible();
    await expect(button(page)).toHaveCount(0);
    await expect(shown(page)).toHaveCount(0);
    await expect(phone.t3.entry("home")).toHaveCount(0);
  });
});

test("a mod with full access runs there, too, and its script comes only to who is signed in", async ({ phone, desk, page, drawer }) => {
  desk.write("deep", "main.tsx", `import { SidebarThreadHeader } from "~/components/sidebar/SidebarThreadHeader";\nexport default (t3) => { t3.wrap(SidebarThreadHeader, (T3) => (props) => <><em>From a full mod</em><T3 {...props} /></>); };`);
  desk.write("deep", "mod.json", JSON.stringify({ api: 1, title: "Deep", icon: "x", version: "1", access: "full", main: "main.tsx" }));
  const seen = watch(page);
  await phone.t3.open("card").catch(() => {});
  await drawer();
  await expect(page.getByText("From a full mod")).toBeVisible();
  const script = seen.find((one) => one.path.endsWith("/full"))!;
  expect(script.status).toBe(200);
  expect((await fetch(`${phone.between.url}${script.path}?id=deep`)).status).toBe(401);
});
