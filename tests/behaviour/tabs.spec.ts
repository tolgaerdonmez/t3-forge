/** A plugin's panel as a tab of T3 Code's own right panel. */
import type { Page } from "@playwright/test";
import { storageKey } from "../../shared/brand.ts";
import { expect, type T3Page, test, world } from "../support/desk.ts";

const strip = (page: Page) => page.locator("[data-right-panel-tab-list]");
/** The tabs by name, the one in front marked. */
const tabs = (page: Page) => strip(page).locator("[data-active-tab]").evaluateAll((all) => all.map((tab) => `${tab.querySelector("[aria-pressed]")!.textContent}${(tab as HTMLElement).dataset.activeTab === "true" ? " *" : ""}`));
const tab = (page: Page, name: string) => strip(page).locator("[data-active-tab]", { hasText: name });
const add = async (page: Page, name: string) => {
  if (await page.getByRole("button", { name: "Add panel surface" }).isVisible()) await page.getByRole("button", { name: "Add panel surface" }).click();
  else await page.getByRole("button", { name: "Toggle right panel" }).click();
  await page.getByRole("menuitem", { name }).or(page.getByRole("button", { name: new RegExp(`^${name}`) })).first().click();
};
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("t3code:right-panel-state:v2") ?? "");
const question = (t3: T3Page) => t3.frame("panel", "inbox").getByText("Release today or on Monday?");

test("the entry opens the tab, closes it, and brings it back from behind another one", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "Inbox").locator("[data-icon=inbox]")).toBeVisible();
  expect(await tabs(page)).toEqual(["Inbox *"]);
  await t3.entry("inbox").click();
  await expect(page.locator("[data-plugin-panel]")).toHaveCount(0);
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
  await t3.entry("inbox").click();
  await add(page, "Files");
  await expect.poll(() => tabs(page)).toEqual(["Inbox", "Files *"]);
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
  await t3.entry("inbox").click();
  await expect.poll(() => tabs(page)).toEqual(["Inbox *", "Files"]);
  // Closed from the sidebar, the panel shows what it showed before.
  await t3.entry("inbox").click();
  await expect.poll(() => tabs(page)).toEqual(["Files *"]);
});

test("the tab stays in its thread, as T3 Code's own do, and is the same page there again", async ({ t3, page }) => {
  await add(page, "Files");
  await expect.poll(() => tabs(page)).toEqual(["Files *"]);
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  await t3.frame("panel", "inbox").locator("body").evaluate(() => { (window as any).same = true; });
  await t3.row("notes").click();
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(world().threads.notes)));
  await expect(strip(page)).toHaveCount(0);
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
  // Opened here, too, and closed again: the other thread's stays.
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  expect(await tabs(page)).toEqual(["Inbox *"]);
  await t3.entry("inbox").click();
  await expect(strip(page)).toHaveCount(0);
  await t3.rowsRest();
  await t3.row("card").click();
  await expect(question(t3)).toBeVisible();
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await tabs(page)).toSorted()).toEqual(["Files", "Inbox *"]);
  expect(await t3.frame("panel", "inbox").locator("body").evaluate(() => (window as any).same)).toBe(true);
  expect(await t3.stillHere()).toBe(true);
  // Also after the window was loaded again.
  await page.reload();
  await expect(question(t3)).toBeVisible();
});

test("open in two threads, it is in front in both, however often the reader changes", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  for (const thread of ["notes", "card", "notes", "card"] as const) {
    await t3.rowsRest();
    await t3.row(thread).click();
    await expect(page).toHaveURL(new RegExp(encodeURIComponent(world().threads[thread])));
    if (await t3.entry("inbox").getAttribute("aria-pressed") === "false") await t3.entry("inbox").click();
    await expect(question(t3)).toBeVisible();
    expect(await tabs(page)).toEqual(["Inbox *"]);
  }
});

test("behind another tab it waits there while the reader is elsewhere", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await add(page, "Files");
  await expect.poll(() => tabs(page)).toEqual(["Inbox", "Files *"]);
  await t3.row("notes").click();
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(world().threads.notes)));
  await expect(strip(page)).toHaveCount(0);
  await t3.rowsRest();
  await t3.row("card").click();
  await expect.poll(() => tabs(page)).toEqual(["Inbox", "Files *"]);
});

test("T3 Code's own means work on it: move, close, close all, fold away, maximise", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await add(page, "Files");
  await add(page, "Diff");
  await expect.poll(() => tabs(page)).toEqual(["Inbox", "Files", "Diff *"]);
  const [from, to] = [(await tab(page, "Inbox").boundingBox())!, (await tab(page, "Diff").boundingBox())!];
  await page.mouse.move(from.x + from.width - 12, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width + 30, to.y + 10, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => tabs(page)).toEqual(["Files", "Diff *", "Inbox"]);
  // T3 Code's drag swallows a click for 50 ms after the drop.
  await page.waitForTimeout(150);
  await tab(page, "Inbox").click();
  await expect(question(t3)).toBeVisible();
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "true");
  // Its place is remembered per thread.
  await t3.row("notes").click();
  await expect(strip(page)).toHaveCount(0);
  await t3.rowsRest();
  await t3.row("card").click();
  await expect.poll(() => tabs(page)).toEqual(["Files", "Diff", "Inbox *"]);
  await page.getByRole("button", { name: /^Maximize/ }).first().click();
  const away = page.locator("[data-chat-column-maximized-away=true]");
  await expect(away).toHaveCount(1);
  await expect(question(t3)).toBeVisible();
  await page.getByRole("button", { name: "Restore panel size" }).first().click();
  await expect(away).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle right panel" }).click();
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
  await t3.entry("inbox").click();
  await expect.poll(() => tabs(page)).toEqual(["Files", "Diff", "Inbox *"]);
  await tab(page, "Inbox").hover();
  await strip(page).getByRole("button", { name: "Close Inbox" }).click();
  await expect.poll(() => tabs(page)).toEqual(["Files", "Diff *"]);
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
  await t3.entry("inbox").click();
  await tab(page, "Inbox").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Close all" }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
});

test.describe("with T3 Code's own page in its place", () => {
  // The desktop app reads one folder, so another page comes in a browser. What is saved is the same code in both.
  test.use({ surface: "browser" });
  test("T3 Code never saves a tab of ours, and its own page finds its tabs untouched", async ({ t3, page, front }) => {
    await add(page, "Files");
    await t3.entry("inbox").click();
    await expect(question(t3)).toBeVisible();
    await add(page, "Diff");
    await t3.entry("inbox").click();
    await expect.poll(() => tabs(page)).toEqual(["Files", "Inbox *", "Diff"]);
    expect(await saved(page)).toContain('"files"');
    expect(await page.evaluate((ours) => Object.entries(localStorage).filter(([key]) => key !== ours).join(), storageKey("view"))).not.toContain("plugin:");
    // The reader's page after "Restore Bundled Frontend": the same storage, without the host.
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    front.show(world().plain);
    await page.reload();
    await expect(t3.writingBox()).toBeVisible();
    await expect.poll(() => tabs(page)).toEqual(["Files", "Diff *"]);
    await tab(page, "Files").click();
    await expect.poll(() => tabs(page)).toEqual(["Files *", "Diff"]);
    // And back again.
    front.show(world().ours);
    await page.reload();
    await expect.poll(() => tabs(page)).toEqual(["Files", "Diff", "Inbox *"]);
    await expect(question(t3)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("T3 Code's own page stands a tab of ours in its storage", async ({ t3, page, front }) => {
    // Should ours ever get there, by an older host or a mistake.
    await add(page, "Files");
    await page.evaluate(() => {
      const key = "t3code:right-panel-state:v2", kept = JSON.parse(localStorage.getItem(key)!);
      for (const panel of Object.values<any>(kept.state.byThreadKey)) { panel.surfaces.push({ id: "workflow-run:plugin:inbox", kind: "workflow-run", environmentId: "plugin", runId: "inbox", title: "Inbox" }); panel.activeSurfaceId = "workflow-run:plugin:inbox"; }
      localStorage.setItem(key, JSON.stringify(kept));
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    front.show(world().plain);
    await page.reload();
    await expect.poll(() => tabs(page)).toEqual(["Files", "Inbox *"]);
    await tab(page, "Files").click();
    await tab(page, "Inbox").hover();
    await strip(page).getByRole("button", { name: "Close Inbox" }).click();
    await expect.poll(() => tabs(page)).toEqual(["Files *"]);
    expect(errors).toEqual([]);
  });
});

test("a plugin that goes takes its tab along, and brings it back", async ({ t3, desk, page }) => {
  await add(page, "Files");
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  const back = desk.edit("inbox", "plugin.json", () => "{ broken");
  await expect.poll(() => tabs(page)).toEqual(["Files *"]);
  back();
  await expect.poll(() => tabs(page)).toEqual(["Files", "Inbox *"]);
  await expect(question(t3)).toBeVisible();
});

test("opening a closed view again leaves the plugin's tab alone", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await add(page, "Files");
  await tab(page, "Inbox").hover();
  await strip(page).getByRole("button", { name: "Close Inbox" }).click();
  await expect.poll(() => tabs(page)).toEqual(["Files *"]);
  expect(await page.evaluate(() => Object.values(localStorage).join())).not.toContain("workflow-run:plugin");
});

test.describe("two plugins", () => {
  test.use({ plugins: ["inbox", "plan"] });
  test("each has its tab, one at a time in front", async ({ t3, page }) => {
    await t3.entry("inbox").click();
    await expect(question(t3)).toBeVisible();
    await t3.entry("plan").click();
    await expect(page.locator("[data-plugin-panel=plan]")).toBeVisible();
    await expect(page.locator("[data-plugin-panel=inbox]")).toHaveCount(0);
    await expect(t3.entry("inbox")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await tabs(page)).length).toBe(2);
    await t3.entry("inbox").click();
    await expect(question(t3)).toBeVisible();
    await t3.entry("inbox").click();
    await expect(page.locator("[data-plugin-panel=plan]")).toBeVisible();
  });
});

test("a new chat has a panel of its own, and without a right panel the button opens the page", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  await page.getByRole("button", { name: /^New thread/ }).first().click();
  await expect(page).toHaveURL(/\/draft\//);
  await expect(question(t3)).toHaveCount(0);
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  await page.goto(t3.at("/pull-requests"));
  await t3.entry("inbox").click();
  await expect(t3.frame("page", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  await t3.entry("inbox").click();
  await expect(page.locator("[data-plugin-page]")).toHaveCount(0);
});

test("the panel's edge can be dragged across a plugin's page, both ways", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  const panel = page.locator("[data-plugin-panel=inbox]"), width = async () => (await panel.boundingBox())!.width, before = await width();
  const drag = async (by: number) => {
    const { x, y, height } = (await panel.boundingBox())!;
    // T3 Code's handle is 4 wide, and its edge may lie between two pixels.
    await page.mouse.move(x + 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + by, y + height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Inwards the pointer runs over the plugin's page, which must not swallow it.
  await drag(120);
  await expect.poll(width).toBeLessThan(before - 60);
  const small = await width();
  await drag(-80);
  await expect.poll(width).toBeGreaterThan(small + 40);
});

test("a plugin that stops says so on its tab and entry, and T3 Code's tabs go on", async ({ t3, desk, page }) => {
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  await add(page, "Files");
  desk.edit("inbox", "server.js", () => "export default () => { throw new Error('no luck'); };");
  await expect(t3.entry("inbox").locator("[data-plugin-error]")).toBeVisible();
  await expect(tab(page, "Inbox").locator("[data-plugin-error]")).toBeVisible();
  await expect.poll(() => tabs(page)).toEqual(["Inbox", "Files *"]);
  await tab(page, "Inbox").click();
  await expect(page.locator("[data-plugin-panel=inbox]")).toBeVisible();
  await tab(page, "Files").click();
  await expect.poll(() => tabs(page)).toEqual(["Inbox", "Files *"]);
});

test.describe("a narrow window", () => {
  test.use({ viewport: { width: 860, height: 800 } });
  test("the entry opens and closes the page", async ({ t3, page }) => {
    await t3.entry("inbox").click();
    await expect(t3.frame("page", "inbox").getByText("Release today or on Monday?")).toBeVisible();
    await t3.entry("inbox").click();
    await expect(page.locator("[data-plugin-page]")).toHaveCount(0);
    await expect(t3.writingBox()).toBeVisible();
  });
});
test("a tab in front doesn't lie over the next thread once the window is narrow", async ({ t3, page }) => {
  await t3.entry("inbox").click();
  await expect(question(t3)).toBeVisible();
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(question(t3)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(t3.address("notes"));
  await expect(t3.writingBox()).toBeVisible();
  await expect(page.locator("[data-plugin-panel]")).toHaveCount(0);
});
