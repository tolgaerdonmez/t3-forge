/** The line above the writing box as a reader uses it: resting on it, pressing it, and its button. */
import type { Page } from "@playwright/test";
import { type Desk, expect, type T3Page, test } from "../support/desk.ts";

const PAGE = `<!doctype html><script src="@page.js"></script><body style="margin:0"><p id="told"></p><button id="choose" onclick="this.setAttribute('aria-pressed', 'true')">choose</button><input id="note"><div style="height:120px"></div>
<script type="module">const all = []; t3.onOpen(({ thread, action }) => { all.push((action ? "action" : "line") + (thread ? "" : " all")); told.textContent = all.join(", "); });</script>`;
function waits(desk: Desk) {
  desk.write("waits", "line.html", PAGE);
  desk.write("waits", "server.js", `export default ({ status }) => { status({ line: "Three things wait", action: "Start" }); };`);
  desk.write("waits", "plugin.json", JSON.stringify({ api: 1, title: "Waits", icon: "W", version: "1", places: { line: "line.html" }, server: "server.js" }));
}
const parts = (t3: T3Page, page: Page) => ({ line: page.locator("[data-plugin-line=waits]"), start: page.locator("[data-plugin-action=waits]"), open: page.locator("[data-plugin-unfolded=waits]"), here: t3.frame("unfolded", "waits") });
/** Like a hand: it comes from the chat, and moves a little before it rests. */
async function restOn(page: Page, box: { x: number; y: number; width: number; height: number }, at = 0.5) {
  const [x, y] = [box.x + box.width * at, box.y + box.height / 2];
  await page.mouse.move(x, y - 200);
  await page.mouse.move(x, y, { steps: 8 });
}
const boxOf = async (page: Page) => (await page.locator("[data-slot=composer-banner]:has([data-plugin-line=waits])").boundingBox())!;

test("resting on the line unfolds it over the chat, leaving folds it, and nothing moves", async ({ t3, desk, page }) => {
  waits(desk);
  const { line, open, here } = parts(t3, page), typing = t3.writingBox();
  await expect(line).toHaveText("Three things wait");
  await typing.click();
  await page.keyboard.type("half a");
  await page.waitForTimeout(1200);
  const places = async () => [await line.boundingBox(), await typing.boundingBox(), await page.locator("[data-timeline-root]").last().boundingBox()], before = await places();
  await restOn(page, await boxOf(page), 0.6);
  await expect(here.locator("#told")).toHaveText("line all");
  await expect(line).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(400);
  expect(await places()).toEqual(before);
  const [list, bar] = [(await open.boundingBox())!, (await line.boundingBox())!];
  expect(list.y + list.height).toBeLessThanOrEqual(bar.y);
  // The keys are where they were.
  await expect(typing).toBeFocused();
  await page.keyboard.type(" message");
  await expect(typing).toContainText("half a message");
  // From the line into the list and back, slowly: one area.
  for (let y = bar.y + 8; y > list.y + 20; y -= 6) { await page.mouse.move(list.x + 200, y); await page.waitForTimeout(25); }
  await page.waitForTimeout(600);
  await expect(open).toBeVisible();
  await page.mouse.move(list.x + 200, bar.y + 8, { steps: 5 });
  await page.waitForTimeout(500);
  await expect(open).toBeVisible();
  await page.mouse.move(list.x + 200, list.y - 60, { steps: 5 });
  await expect(open).toHaveCount(0);
  await expect(typing).toBeFocused();
});

test("passing over it does nothing, nor does a hand that is typing", async ({ t3, desk, page }) => {
  waits(desk);
  const { line, open } = parts(t3, page), typing = t3.writingBox();
  await expect(line).toBeVisible();
  await page.waitForTimeout(500);
  const bar = await boxOf(page), box = (await typing.boundingBox())!;
  await page.mouse.move(bar.x + 200, bar.y - 150);
  await page.mouse.move(bar.x + 200, box.y + 10, { steps: 25 });
  await page.waitForTimeout(500);
  await expect(open).toHaveCount(0);
  await typing.click();
  const typed = page.keyboard.type("a sentence that takes a while to write", { delay: 60 });
  await page.waitForTimeout(300);
  await page.mouse.move(bar.x + 210, bar.y + 10, { steps: 3 });
  await typed;
  await page.waitForTimeout(500);
  await expect(open).toHaveCount(0);
  await expect(typing).toContainText("a sentence that takes a while to write");
});

test("a press keeps it open, the next one folds it, and it stays folded under the pointer", async ({ t3, desk, page }) => {
  waits(desk);
  const { line, open, here } = parts(t3, page), bar = await line.waitFor().then(() => boxOf(page)), away = () => page.mouse.move(bar.x + 200, bar.y - 330, { steps: 4 });
  await restOn(page, bar);
  await expect(here.locator("#told")).toHaveText("line all");
  // Anywhere on the line, not on its words.
  await page.mouse.click(bar.x + bar.width * 0.6, bar.y + 12);
  await away();
  await page.waitForTimeout(700);
  await expect(open).toBeVisible();
  // The same page, told nothing new.
  await expect(here.locator("#told")).toHaveText("line all");
  await page.mouse.move(bar.x + 300, bar.y + 12, { steps: 4 });
  await page.mouse.click(bar.x + 300, bar.y + 12);
  await expect(open).toHaveCount(0);
  await page.mouse.move(bar.x + 320, bar.y + 13, { steps: 4 });
  await page.waitForTimeout(500);
  await expect(open).toHaveCount(0);
  await away();
  await restOn(page, bar);
  await expect(open).toBeVisible();
});

test("what the reader began in it isn't folded away by the pointer", async ({ t3, desk, page }) => {
  waits(desk);
  const { line, open, here } = parts(t3, page), bar = await line.waitFor().then(() => boxOf(page));
  await restOn(page, bar);
  await here.locator("#choose").click();
  await page.mouse.move(bar.x + 200, 60, { steps: 5 });
  await page.waitForTimeout(700);
  await expect(here.locator("#choose")).toHaveAttribute("aria-pressed", "true");
  await here.locator("#note").click();
  await page.keyboard.type("a note");
  await page.mouse.move(bar.x + 200, 60, { steps: 5 });
  await page.waitForTimeout(700);
  await expect(here.locator("#note")).toHaveValue("a note");
  // Escape folds it, and the keys are back on the line.
  await page.keyboard.press("Escape");
  await expect(open).toHaveCount(0);
  await expect(line).toBeFocused();
});

test("its button tells the page so, also when the pointer had unfolded it", async ({ t3, desk, page }) => {
  waits(desk);
  const { line, start, open, here } = parts(t3, page), bar = await line.waitFor().then(() => boxOf(page));
  await start.click();
  await expect(here.locator("#told")).toHaveText("action all");
  await expect(start).toHaveCount(0);
  await page.mouse.move(bar.x + 200, 60, { steps: 5 });
  await page.waitForTimeout(600);
  await expect(open).toBeVisible();
  await line.click();
  await expect(open).toHaveCount(0);
  await page.mouse.move(bar.x + 200, 60, { steps: 5 });
  await restOn(page, bar);
  await expect(here.locator("#told")).toHaveText("line all");
  await start.click();
  await expect(here.locator("#told")).toHaveText("line all, action all");
  await expect(open.locator("iframe")).toBeFocused();
});

test("by the keyboard: a button that says whether it is open", async ({ t3, desk, page }) => {
  waits(desk);
  const { open, start } = parts(t3, page), line = page.getByRole("button", { name: "Three things wait" });
  await expect(line).toHaveAttribute("aria-expanded", "false");
  await line.focus();
  await page.keyboard.press("Tab");
  await expect(start).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(line).toHaveAttribute("aria-expanded", "true");
  await expect(open.locator("iframe")).toBeFocused();
  await t3.hearsKeys("unfolded", "waits");
  await page.keyboard.press("Escape");
  await expect(line).toHaveAttribute("aria-expanded", "false");
  await expect(line).toBeFocused();
});

test.describe("by touch", () => {
  test.use({ surface: "browser", hasTouch: true, viewport: { width: 800, height: 860 } });
  test("a tap unfolds the line, the next one folds it", async ({ t3, desk, page }) => {
    waits(desk);
    const { line, open, here } = parts(t3, page), bar = await line.waitFor().then(() => boxOf(page)), tap = () => page.touchscreen.tap(bar.x + bar.width * 0.6, bar.y + 12);
    await tap();
    await expect(here.locator("#told")).toHaveText("line all");
    await page.waitForTimeout(700);
    await expect(open).toBeVisible();
    await tap();
    await expect(open).toHaveCount(0);
    await page.waitForTimeout(600);
    await expect(open).toHaveCount(0);
  });
});

test.describe("with less motion", () => {
  test.use({ surface: "browser" });
  test("it is there at once", async ({ t3, desk, page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    waits(desk);
    const { line, here } = parts(t3, page);
    await page.evaluate(() => { const own = Element.prototype.animate; (window as any).moved = 0; Element.prototype.animate = function (...input) { if (this.matches("[data-plugin-above]")) (window as any).moved++; return own.apply(this, input); }; });
    await line.click();
    await expect(here.locator("#told")).toBeVisible();
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => (window as any).moved)).toBe(0);
  });
});
