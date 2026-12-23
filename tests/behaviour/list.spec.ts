/** The families sample orders, filters, nests and redraws the threads in the sidebar. */
import { expect, test, type T3Page, world } from "../support/desk.ts";

test.use({ plugins: ["families"], thread: "login" });
const drawn = (t3: T3Page) => t3.page.locator("li[data-plugin-row]");
test.beforeEach(async ({ t3 }) => { await expect(drawn(t3)).toHaveCount(7); });
const only = (order: string[], names: string[]) => order.filter((name) => names.includes(name));
const OTHERS = ["card", "notes", "libraries", "login"];

test("members stand indented under their lead, everything else is T3 Code's", async ({ t3 }) => {
  const order = await t3.order();
  expect(order.slice(order.indexOf("alpha"), order.indexOf("alpha") + 4)).toEqual(["alpha", "alpha1", "alpha2", "alpha3"]);
  expect(order.slice(order.indexOf("beta"), order.indexOf("beta") + 3)).toEqual(["beta", "beta1", "beta2"]);
  expect((await t3.row("alpha1").boundingBox())!.x).toBeGreaterThan((await t3.row("alpha").boundingBox())!.x);
  for (const name of OTHERS) await expect(t3.row(name as "card")).not.toHaveAttribute("data-plugin-row");
  await expect(t3.row("alpha")).toContainText("1 waiting for you");
  // Its styles come from a file of their own.
  await expect(t3.row("alpha").locator(".lead")).toHaveCSS("display", "flex");
});

test("a redrawn row opens, has T3 Code's menu, and takes the keyboard", async ({ t3, page }) => {
  const row = (name: "alpha1" | "alpha3") => t3.row(name).locator("[data-sidebar-row]");
  await t3.rowsRest();
  await row("alpha1").click();
  await expect.poll(() => t3.isOpen("alpha1")).toBe(true);
  await expect(row("alpha1")).toHaveAttribute("aria-current", "page");
  await row("alpha3").click({ button: "right" });
  await expect(page.getByRole("menu").first()).toContainText(/rename/i);
  await page.keyboard.press("Escape");
  await row("alpha1").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => t3.isOpen("alpha2")).toBe(true);
});

test.describe("renaming", () => {
  const row = (t3: T3Page, name: "alpha1" | "beta1" = "alpha1") => t3.row(name).locator("[data-sidebar-row]");
  const title = (t3: T3Page) => t3.row("alpha1").locator('[data-t3="title"]'), field = (t3: T3Page, name: "alpha1" | "beta1" = "alpha1") => t3.row(name).getByLabel("Thread title");
  /** Not how wide: a check beside this one may open the thread, and then a short time stands where "Done" was. */
  const place = async (t3: T3Page) => Promise.all([t3.row("alpha1"), t3.row("alpha2"), title(t3)].map(async (one) => { const { x, y, height } = (await one.boundingBox())!; return { x, y, height }; }));

  test("stands in the plugin's title, and nothing moves", async ({ t3, page }) => {
    await t3.rowsRest();
    const before = await place(t3);
    await row(t3).dblclick();
    await expect(field(t3)).toBeFocused();
    await expect(field(t3)).toHaveValue("Research");
    expect(await place(t3)).toEqual(before);
    const [there, text] = [(await field(t3).boundingBox())!, before[2]!];
    expect(there.height).toBe(text.height);
    expect(there.x).toBe(text.x);
    // Its letters are the title's own.
    expect(await field(t3).evaluate((one) => getComputedStyle(one).fontSize)).toBe(await title(t3).evaluate((one) => getComputedStyle(one).fontSize));
    // Only what stood there is gone, also T3 Code's own row.
    await expect(t3.row("alpha1")).toHaveAttribute("data-plugin-row");
    // Keys and presses belong to the field, not to the row.
    await field(t3).press("ArrowRight");
    await field(t3).pressSequentially(" of x");
    await field(t3).click();
    await expect(field(t3)).toHaveValue("Research of x");
    await field(t3).press("Escape");
    await expect(field(t3)).toHaveCount(0);
    await expect(row(t3)).toContainText("Research");
    // Under the mouse T3 Code's buttons stand beside the title again.
    await page.mouse.move(900, 300);
    expect(await place(t3)).toEqual(before);
  });
  // Every check sees the same threads, so this one renames a thread the others don't read.
  test("Enter saves, a press outside saves, an empty title doesn't", async ({ t3, page }) => {
    await t3.rowsRest();
    await row(t3, "beta1").focus();
    await page.keyboard.press("F2");
    await field(t3, "beta1").fill("With the <b>keys</b>");
    await field(t3, "beta1").press("Enter");
    await expect(row(t3, "beta1")).toContainText("With the <b>keys</b>");
    await row(t3, "beta1").focus();
    await page.keyboard.press("F2");
    await field(t3, "beta1").fill("Write release notes");
    await t3.writingBox().click();
    await expect(field(t3, "beta1")).toHaveCount(0);
    await expect(row(t3, "beta1")).toContainText("Write release notes");
    await row(t3, "beta1").focus();
    await page.keyboard.press("F2");
    await field(t3, "beta1").fill(" ");
    await field(t3, "beta1").press("Enter");
    await expect(row(t3, "beta1")).toContainText("Write release notes");
  });
  test("starts from T3 Code's menu, and works for a row that names no place for its title", async ({ t3, desk, page }) => {
    desk.edit("families", "threads.js", (code) => code.replace('<span data-t3="title">', "<span>"));
    // Until the edited file has answered, T3 Code's own rows stand there. They have no such place either, and are taller.
    await expect(t3.row("alpha1").locator('[data-t3="title"]')).toHaveCount(0);
    await expect(drawn(t3)).toHaveCount(7);
    await t3.rowsRest();
    const before = await t3.row("alpha1").boundingBox();
    // On a busy computer the row may just have moved after all, and T3 Code ignores the press.
    await expect(async () => { await row(t3).click({ button: "right" }); await expect(page.getByRole("menuitem", { name: /rename/i })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 8000 });
    await page.getByRole("menuitem", { name: /rename/i }).click();
    await expect(field(t3)).toBeFocused();
    expect(await t3.row("alpha1").boundingBox()).toEqual(before);
    await field(t3).press("Escape");
    await expect(field(t3)).toHaveCount(0);
  });
});

test("the project's logo is T3 Code's own", async ({ t3, desk }) => {
  desk.edit("families", "threads.js", (code) => code.replace('<u data-t3="harness"></u>', '<u data-t3="harness"></u><u data-t3="project">none</u>'));
  const look = (one: import("@playwright/test").Locator) => one.evaluate((logo) => { const { width, height, borderRadius, backgroundColor } = getComputedStyle(logo); return { width, height, borderRadius, backgroundColor, text: logo.textContent, tag: logo.tagName }; });
  const ours = t3.row("alpha1").locator('[slot="t3-project"] > *').first();
  await expect(ours).toBeVisible();
  await expect(t3.row("alpha1").getByText("none", { exact: true })).toBeHidden();
  // The first thing in T3 Code's own row is the same logo.
  await expect.poll(() => look(ours)).toEqual(await look(t3.row("login").locator("[data-sidebar-row] .size-4").first()));
});

test("T3 Code's own icons and time stand where the plugin wants them", async ({ t3, desk }) => {
  await expect(t3.row("alpha1").getByRole("img", { name: "Replay" }).locator("svg, img, span").first()).toBeVisible();
  desk.edit("families", "threads.js", (code) => code.replace('<u data-t3="harness"></u>', '<u data-t3="harness"></u><u data-t3="device">${esc(thread.device)}</u><u data-t3="time">never</u><i>${esc(thread.harness)}</i>'));
  await expect(t3.row("alpha1").locator("i").last()).toHaveText("Replay");
  await expect(t3.row("alpha1").locator('[slot="t3-device"] svg')).toBeVisible();
  await expect(t3.row("alpha1").locator('[slot="t3-time"]')).toHaveText(/^(now|\d+[a-z]+)$/);
});

test("a thread that finished and wasn't looked at has T3 Code's Done mark, until it is opened", async ({ t3, page }) => {
  const row = t3.row("alpha3"), press = row.locator("[data-sidebar-row]"), size = async () => { const { width, height } = (await row.boundingBox())!; return { width, height }; };
  // In a fresh sample nobody has looked at it yet.
  await t3.rowsRest();
  await press.click();
  await expect.poll(() => t3.isOpen("alpha3")).toBe(true);
  // To T3 Code, a press on the thread that is open is no new look at it.
  await t3.rowsRest();
  await t3.row("card").locator("[data-sidebar-row]").click();
  await expect.poll(() => t3.isOpen("card")).toBe(true);
  await expect(row).not.toContainText("Done");
  await t3.rowsRest();
  const before = await size();
  await expect(async () => { await press.click({ button: "right" }); await expect(page.getByRole("menuitem", { name: "Mark unread" })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 8000 });
  await page.getByRole("menuitem", { name: "Mark unread" }).click();
  // It comes and goes by itself: the plugin draws nothing anew, and nothing moves.
  await expect(row.getByText("Done", { exact: true })).toBeVisible();
  await expect(row.locator('[slot="t3-time"] svg')).toBeVisible();
  expect(await size()).toEqual(before);
  expect(await row.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0);
  await t3.rowsRest();
  await press.click();
  await expect(row).not.toContainText("Done");
  expect(await size()).toEqual(before);
});

test.describe("in two windows", () => {
  // The desktop window here keeps no settings, and there is only one.
  test.use({ surface: "browser" });
  test("a change of T3 Code's language reaches the list, a page and the entry", async ({ t3, desk, page, context }) => {
    desk.edit("families", "threads.js", (code) => code.replace('label: "Show"', "label: t3.language").replace("  controls: [", "  get controls() { return [").replace(/\n  \],\n  list/, "\n  ]; },\n  list"));
    desk.write("speaks", "index.html", `<!doctype html><script src="@page.js"></script><p></p><script type="module">t3.onContext(() => { document.querySelector("p").textContent = t3.language; });</script>`);
    desk.write("speaks", "plugin.json", JSON.stringify({ api: 1, title: "Notes", icon: "1", version: "1", places: { panel: "index.html" }, languages: { de: { title: "Notizen" } } }));
    await t3.openMenus();
    await expect(t3.menu("en")).toBeVisible();
    await page.keyboard.press("Escape");
    await t3.entry("speaks").click();
    await expect(t3.frame("panel", "speaks").locator("p")).toHaveText("en");
    // T3 Code hears of its settings from another window.
    const other = await context.newPage();
    await other.route("**/empty", (route) => route.fulfill({ contentType: "text/html", body: "" }));
    await other.goto(`${t3.url}/empty`);
    await other.evaluate(() => { const key = "t3code:client-settings:v1"; localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), language: "de" })); });
    await expect(t3.frame("panel", "speaks").locator("p")).toHaveText("de");
    await t3.openMenus();
    await expect(t3.menu("de")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(t3.entry("speaks")).toHaveAccessibleName("Notizen");
    expect(await t3.stillHere()).toBe(true);
  });
});

test("settings open beside the list, change it at once, and leave it usable", async ({ t3, desk, page }) => {
  desk.write("families", "settings.html", `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><button>Louder</button><script type="module">document.querySelector("button").onclick = () => t3.call("louder");</script>`);
  desk.edit("families", "server.js", (code) => code.replace(/\}\s*;?\s*$/, '  return { louder() { send("loud", true); } };\n};\n'));
  desk.edit("families", "threads.js", (code) => code.replace("${esc(thread.title)}</span><small>", "${esc(thread.title)}${loud}</span><small>").replace("let families = {};", 'let families = {}, loud = "";') + '\nt3.on("loud", () => { loud = "!"; t3.refresh(); });\n');
  desk.edit("families", "plugin.json", (text) => text.replace('"list":', '"settings": "settings.html", "list":'));
  const opener = t3.filter(), box = page.locator("[data-plugin-settings]");
  await expect(opener).toBeVisible();
  await expect(drawn(t3)).toHaveCount(7);
  await t3.openMenus();
  await page.locator("[data-plugin-settings-button]").click();
  await expect(box).toBeVisible();
  // One press, one thing on screen.
  await expect(t3.menus()).toHaveCount(0);
  const button = (await opener.boundingBox())!, at = (await box.boundingBox())!;
  expect(at.x).toBeGreaterThanOrEqual(button.x + button.width);
  // The edits above may still give the page a new frame, and a press in the old one goes nowhere.
  await expect(async () => { await page.frameLocator("[data-plugin-settings] iframe").frameLocator("iframe").getByRole("button", { name: "Louder" }).click({ timeout: 2000 }); }).toPass({ timeout: 8000 });
  await expect(t3.row("alpha1")).toContainText("Research!");
  await t3.rowsRest();
  await t3.row("alpha3").locator("[data-sidebar-row]").click();
  await expect.poll(() => t3.isOpen("alpha3")).toBe(true);
  await expect(box).toBeVisible();
  await box.focus();
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("folding hides members but never one that waits for you, also after a reload", async ({ t3, page }) => {
  await t3.rowsRest();
  await t3.row("alpha").getByRole("button", { name: "Threads of Alpha" }).click();
  await expect.poll(() => t3.order()).not.toContain("alpha1");
  expect(only(await t3.order(), ["alpha", "alpha1", "alpha2", "alpha3"])).toEqual(["alpha", "alpha2"]);
  await page.reload();
  await expect(drawn(t3)).toHaveCount(5);
  expect(await t3.isOpen("login")).toBe(true);
});

test("its menus filter and sort", async ({ t3, page }) => {
  await t3.choose("Show", "Families");
  await expect.poll(async () => only(await t3.order(), OTHERS)).toEqual([]);
  await t3.choose("Show", "Waiting for me");
  await expect.poll(() => t3.order()).toEqual(["alpha", "alpha2", "beta", "beta2"]);
  await t3.choose("Show", "All threads");
  await t3.choose("Sort", "By name");
  await expect.poll(async () => only(await t3.order(), OTHERS)).toEqual(["libraries", "login", "notes", "card"]);
});

test("T3 Code's order isn't touched by dragging while a plugin orders the list", async ({ t3, page }) => {
  await t3.rowsRest();
  const before = await t3.order(), own = before.filter((name) => OTHERS.includes(name)) as "card"[], [first, moved] = [own[0]!, own.at(-1)!], place = async (name: "card") => (await t3.row(name).locator("[data-sidebar-row]").boundingBox())!;
  await t3.row(moved).locator("[data-sidebar-row]").evaluate((one) => one.scrollIntoView({ block: "center" }));
  const from = await place(moved), to = await place(first);
  await page.mouse.move(from.x + 90, from.y + 12);
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y, { steps: 3 });
  await page.mouse.move(from.x + 90, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  // T3 Code would show a new order at once, and its server a moment later.
  for (let look = 0; look < 8; look++) { expect(await t3.order()).toEqual(before); await page.waitForTimeout(150); }
});

test("a plugin can add a color and a line to T3 Code's own row", async ({ t3, desk }) => {
  desk.edit("families", "threads.js", (code) => code.replace("return answer;", 'for (const item of answer) if (byKey(item.id)) Object.assign(item, { color: "#e0762f", after: "<small>due on Monday</small>" });\n    return answer;').replace("list(threads, view) {", 'list(threads, view) {\n    const byKey = (id) => threads.find((one) => one.id === id)?.title === "Notes for Monday";'));
  await expect(t3.page.getByText("due on Monday")).toBeVisible();
  await expect(t3.row("notes")).not.toHaveAttribute("data-plugin-row");
  await expect(t3.row("notes")).toHaveCSS("box-shadow", /224, 118, 47/);
});

test("an edit shows, a mistake gives T3 Code's list back with a note, the repair undoes it", async ({ t3, desk, page }) => {
  const own = await t3.order(), undo = desk.edit("families", "threads.js", (code) => code.replace("threads`}</small>", "people`}</small>"));
  await expect(t3.row("beta")).toBeVisible();
  undo();
  const repair = desk.edit("families", "threads.js", (code) => code.replace("list(threads, view) {", 'list(threads, view) {\n    throw new Error("boom");'));
  await expect(page.locator("[data-plugin-list-error]")).toHaveAttribute("title", /boom/);
  await expect(drawn(t3)).toHaveCount(0);
  expect((await t3.order()).toSorted()).toEqual(own.toSorted());
  repair();
  await expect(drawn(t3)).toHaveCount(7);
  await expect(page.locator("[data-plugin-list-error]")).toHaveCount(0);
});

test("a plugin that hangs doesn't freeze T3 Code, which takes its list back", async ({ t3, desk, page }) => {
  desk.edit("families", "threads.js", (code) => code.replace("list(threads, view) {", "list(threads, view) {\n    for (;;) {}"));
  await expect(page.locator("[data-plugin-list-error]")).toHaveAttribute("title", /no answer/);
  await expect(drawn(t3)).toHaveCount(0);
  await t3.row("notes").locator("[data-sidebar-row]").click();
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
});

test("removing the plugin gives T3 Code's list back", async ({ t3, desk, page }) => {
  (await import("node:fs")).rmSync(`${desk.own}/families`, { recursive: true });
  await expect(drawn(t3)).toHaveCount(0);
  await expect(page.locator("[data-plugin-controls]")).toHaveCount(0);
  expect(await t3.order()).toHaveLength(Object.keys(world().threads).length);
});

test.describe("a low window", () => {
  test.use({ thread: "card", viewport: { width: 1280, height: 480 } });
  test("the open thread is in sight where the plugin puts it, and the reader's scrolling stays", async ({ t3, desk, page }) => {
    // T3 Code has it far down: it is the oldest one.
    desk.write("families", "threads.js", `let n = 0; setInterval(() => { n++; t3.refresh(); }, 400); export default { list: (threads) => threads.toSorted((a, b) => (a.threadId === ${JSON.stringify(world().threads.card)} ? -1 : b.threadId === ${JSON.stringify(world().threads.card)} ? 1 : 0)).map(({ id, title }) => ({ id, html: "<p>" + title + " " + n + "</p>" + "<br>".repeat(4) })) };`);
    await page.reload();
    await expect(page.locator("li[data-plugin-row]").first()).toHaveAttribute("data-thread-item", new RegExp(`${world().threads.card}$`));
    await expect(t3.row("card")).toBeInViewport({ ratio: 0.9 });
    const list = page.locator("[data-slot=scroll-area-viewport]", { has: page.locator("li[data-thread-item]") });
    await list.evaluate((one) => one.scrollTo({ top: 300 }));
    const turn = () => t3.row("notes").locator("[data-plugin-markup]").evaluate((one) => Number(/(\d+)\s*$/.exec(one.shadowRoot!.textContent!)![1])), now = await turn();
    // New answers of the plugin, several of them.
    await expect.poll(turn).toBeGreaterThan(now + 2);
    expect(await list.evaluate((one) => one.scrollTop)).toBe(300);
  });
});
