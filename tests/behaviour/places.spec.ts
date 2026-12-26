/** Where mods appear in T3 Code. */
import fs from "node:fs";
import path from "node:path";
import { THEMES } from "../../cli/stand/stand.ts";
import { expect, test } from "../support/desk.ts";

test("a card stands inside the message, other code blocks stay T3 Code's", async ({ t3, page }) => {
  await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
  await expect(page.getByText("echo hello")).toBeVisible();
});

test("without its mod, a card is T3 Code's own code block", async ({ t3, desk, page }) => {
  await expect(page.locator("[data-mod-card]")).toHaveCount(1);
  (await import("node:fs")).rmSync(`${desk.own}/inbox`, { recursive: true });
  await expect(page.locator("[data-mod-card]")).toHaveCount(0);
  await expect(page.getByText('"mod":"inbox"')).toBeVisible();
});

test("the sidebar entry shows a number and opens the panel, and an answer reaches every place and the file", async ({ t3, desk }) => {
  await expect(t3.entry("inbox")).toContainText("2");
  await t3.entry("inbox").click();
  const panel = t3.frame("panel", "inbox"), card = t3.frame("card", "inbox");
  await expect(panel.getByText("Release today or on Monday?")).toBeVisible();
  await expect(t3.entry("inbox").locator("[data-mod-error]")).toHaveCount(0);
  await card.getByRole("button", { name: "Second" }).click();
  await expect(panel.locator("[data-question=name] [aria-pressed=true]")).toHaveText("Second");
  await expect(t3.entry("inbox")).toContainText("1");
  expect(desk.readData("inbox", "name.json").answer).toBe("Second");
});

test("a line above the writing box says what waits, before anything is open", async ({ t3, page }) => {
  const line = page.locator("[data-mod-line=inbox]");
  await expect(line).toHaveText("2 questions wait for you");
  const [lineBox, writingBox] = [await line.boundingBox(), await t3.writingBox().boundingBox()];
  expect(lineBox!.y).toBeLessThan(writingBox!.y);
  await line.click();
  await t3.frame("unfolded", "inbox").locator("[data-question=release]").getByRole("button", { name: "Monday" }).click();
  await expect(line).toHaveText("1 question waits for you");
});

test("a page covers the chat and gives it back, with what was typed there", async ({ t3, page }) => {
  await t3.writingBox().click();
  await page.keyboard.type("half a message");
  await t3.entry("inbox").click({ modifiers: ["ControlOrMeta"] });
  await expect(t3.frame("page", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  await expect(t3.writingBox()).toBeHidden();
  await page.getByRole("button", { name: "Close Inbox" }).click();
  await expect(t3.writingBox()).toContainText("half a message");
  expect(await t3.stillHere()).toBe(true);
});

test("the thread already on screen comes back from a mod's page, and a panel stays in its thread", async ({ t3, page }) => {
  const activeRows = page.locator('li[data-thread-item] [data-sidebar-row][aria-current="page"]');
  await expect(activeRows).toHaveCount(1);
  await t3.writingBox().click();
  await page.keyboard.type("still here");
  await t3.entry("inbox").click({ modifiers: ["ControlOrMeta"] });
  await expect(t3.frame("page", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  await expect(t3.writingBox()).toBeHidden();
  // A page covers the chat: no thread row is the open thread while it stands there.
  await expect(activeRows).toHaveCount(0);
  await expect(page.locator('li[data-thread-item] [data-sidebar-row][class~="bg-sidebar-row-active"]')).toHaveCount(0);
  // The row that is already open doesn't change the route, so the page has to give way by itself.
  await t3.rowsRest();
  await t3.row("card").locator("[data-sidebar-row]").click();
  await expect(page.locator("[data-mod-page=inbox]")).toHaveCount(0);
  await expect(activeRows).toHaveCount(1);
  await expect(t3.writingBox()).toBeVisible();
  await expect(t3.writingBox()).toContainText("still here");
  expect(await t3.stillHere()).toBe(true);
  // A panel is part of the thread: the chat stays and so does its row's active state, as T3 Code's own tabs do.
  await t3.entry("inbox").click();
  await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  await expect(activeRows).toHaveCount(1);
  await t3.rowsRest();
  await t3.row("card").locator("[data-sidebar-row]").click();
  await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  await expect(activeRows).toHaveCount(1);
});

test("when the hub stops, the entries stay, say so, and are back with it", async ({ t3, desk, front, page }) => {
  const note = t3.entry("@off"), said = page.getByRole("dialog").locator("[data-mod-trouble]");
  await expect(t3.entry("inbox")).toBeEnabled();
  await expect(note).toHaveCount(0);
  const port = Number(new URL(desk.hubUrl).port);
  await desk.stopHub();
  await expect(note).toHaveAccessibleName(/^Mods are off/);
  await expect(note).toHaveText("Mods are off");
  await expect(t3.entry("inbox")).toBeDisabled();
  // Also for a window that comes only now.
  await page.reload();
  await note.click();
  await expect(said).toContainText("gives no answer");
  expect(await t3.copies(said.getByRole("button"))).toContain("node cli/main.ts status --json");
  await desk.startHub(front.origins, port);
  await expect(note).toHaveCount(0);
  await expect(said).toHaveCount(0);
  await expect(t3.entry("inbox")).toBeEnabled();
});

test("the open panel is there again after a reload", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(page.locator("[data-mod-panel=inbox]")).toBeVisible();
  await page.reload();
  await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
});

test.describe("on a phone's width", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("card and line fit, and a panel opens as a page", async ({ desk, front, mods, page }) => {
    // The sidebar is folded away here, so the page is ready when the card is.
    const { T3Page } = await import("../support/desk.ts");
    desk.add(...mods);
    await desk.startHub(front.origins);
    front.connect({ hub: desk.hubUrl, key: desk.key, proof: desk.proof });
    const t3 = new T3Page(page, front.url);
    await page.goto(t3.address("card"));
    await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
    await page.locator("[data-mod-line=inbox]").click();
    await expect(t3.frame("unfolded", "inbox").getByText("Release today or on Monday?")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await t3.frame("unfolded", "inbox").locator("body").evaluate(() => void (window as any).t3.open("panel"));
    await expect(t3.frame("page", "inbox").getByText("Release today or on Monday?")).toBeVisible();
    // Also without a page of its own.
    desk.edit("inbox", "mod.json", (text) => text.replace(/, "page": "[^"]+"/, ""));
    await expect.poll(async () => (await desk.mod("inbox"))?.places.page).toBeUndefined();
    await expect(t3.frame("page", "inbox").getByText("Release today or on Monday?")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test("a page doesn't stand beside its own panel", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(page.locator("[data-mod-panel=inbox]")).toBeVisible();
  await t3.entry("inbox").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator("[data-mod-page=inbox]")).toBeVisible();
  // Its tab waits behind the page.
  await expect(page.locator("[data-mod-panel=inbox]")).toBeHidden();
});

test("a mod knows which threads T3 Code marks as done, and that one was opened", async ({ t3, desk, page }) => {
  const done = page.locator('[data-sidebar-row][aria-label*=", Done"]'), line = page.locator("[data-mod-line=looks]");
  const marked = async () => (await done.evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")!.split(", Done")[0]!))).sort(), told = async () => JSON.parse((await line.textContent()) || "[]") as string[];
  // The checks beside this one open threads, too, so both are asked at the same time.
  const agree = () => expect(async () => expect(await told()).toEqual(await marked())).toPass({ timeout: 6000 });
  desk.write("looks", "index.html", `<script src="@page.js"></script><script type="module">let last = ""; setInterval(async () => { const line = JSON.stringify((await t3.threads.list()).filter((one) => one.unseen && one.section === "active").map((one) => one.title).sort()); if (line !== last) t3.status({ line: (last = line) }); }, 200);</script>`);
  desk.write("looks", "mod.json", JSON.stringify({ api: 1, title: "Looks", icon: "L", version: "1", places: { top: "index.html" }, uses: ["threads"] }));
  await expect(line).not.toHaveText("");
  await agree();
  await t3.rowsRest();
  const row = page.locator("[data-sidebar-row]").filter({ hasText: "Compare two libraries" }).first(), unread = async () => { await row.click({ button: "right" }); await page.getByRole("menuitem", { name: /unread/i }).click(); };
  if (!(await told()).includes("Compare two libraries")) await unread();
  await expect.poll(told).toContain("Compare two libraries");
  await agree();
  await row.click();
  await expect.poll(told).not.toContain("Compare two libraries");
  await agree();
  await unread();
});

test("back and forward lead to a mod's page, too, and stay T3 Code's own", async ({ t3, desk, page }) => {
  desk.write("leads", "index.html", `<script src="@page.js"></script><button id="go">go</button><script type="module">go.onclick = async () => { const threads = await t3.threads.list(); t3.threads.open(threads.find((one) => one.title === "Notes for Monday")); };</script>`);
  desk.write("leads", "mod.json", JSON.stringify({ api: 1, title: "Leads", icon: "L", version: "1", places: { page: "index.html" }, uses: ["threads", "open-thread"] }));
  const covered = page.locator("[data-mod-page=leads]"), step = async (way: "back" | "forward") => {
    // The buttons are the desktop window's; a browser has its own.
    const button = page.getByRole("button", { name: `Go ${way}` });
    if (await button.isVisible()) await button.click(); else await page.evaluate((to) => history[to](), way);
  };
  await t3.entry("leads").click();
  await t3.frame("page", "leads").locator("#go").click();
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
  await expect(covered).toHaveCount(0);
  // One step back is the page, the next what was there before it.
  await step("back");
  await expect(covered).toBeVisible();
  expect(t3.isOpen("card")).toBe(true);
  await step("back");
  await expect(covered).toHaveCount(0);
  await expect(t3.writingBox()).toBeVisible();
  expect(t3.isOpen("card")).toBe(true);
  await step("forward");
  await expect(covered).toBeVisible();
  await step("forward");
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
  await expect(covered).toHaveCount(0);
  // The tab stays where it is, whatever the steps.
  await t3.entry("inbox").click();
  await expect(page.locator("[data-mod-panel=inbox]")).toBeVisible();
  await step("back");
  await expect(covered).toBeVisible();
  await step("forward");
  await expect(covered).toHaveCount(0);
  await expect(page.locator("[data-mod-panel=inbox]")).toBeVisible();
  expect(await t3.stillHere()).toBe(true);
  // After a reload a page is still one step.
  await t3.entry("leads").click();
  await expect(covered).toBeVisible();
  await page.reload();
  await expect(covered).toBeVisible();
  await step("back");
  await expect(covered).toHaveCount(0);
  await expect(t3.writingBox()).toBeVisible();
});

test("the colors mod writers use are all there", async ({ t3 }) => {
  const names = await t3.frame("card", "inbox").locator("body").evaluate(() => new Promise<string[]>((resolve) => window.t3.onContext(({ theme }) => resolve(Object.keys(theme.variables)))));
  for (const theme of Object.values(THEMES)) expect(names).toEqual(expect.arrayContaining(Object.keys(theme.variables)));
});

test("a failed update is told in the sidebar", async ({ desk, t3 }) => {
  const entry = t3.entry("@update");
  await expect(t3.entry("inbox")).toBeVisible();
  await expect(entry).toHaveCount(0);
  fs.writeFileSync(path.join(desk.home, "update-failed.md"), "# The host doesn't fit T3 Code v9.9.9\n");
  await expect(entry).toHaveAccessibleName(/^Mods need an update: .*v9\.9\.9.*update-failed\.md/);
  await expect(entry).toHaveText("Mods need an update");
  fs.rmSync(path.join(desk.home, "update-failed.md"));
  await expect(entry).toHaveCount(0);
});

test("a site that opens T3 Code's page can't speak to the mods in it", async ({ t3, page, surface }) => {
  test.skip(surface === "desktop", "no site opens the desktop app's window");
  const opened = page.context().waitForEvent("page");
  await page.evaluate((url) => { window.open(url); }, t3.address("card"));
  const other = await opened;
  await other.locator("[data-mod-card=inbox] iframe").waitFor();
  expect(await other.evaluate(() => window.opener)).toBeNull();
});
