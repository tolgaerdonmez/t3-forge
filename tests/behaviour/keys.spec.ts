/** What the reader writes in T3 Code reaches T3 Code, whatever a mod's page tries. No window.focus() here: it takes the keys from the checks beside this one, too. */
import type { Page } from "@playwright/test";
import { type Desk, expect, type T3Page, test } from "../support/desk.ts";

const page_ = (desk: Desk, code: string, places: object = { top: "index.html" }) => {
  desk.write("keys", "index.html", `<!doctype html><script src="@page.js"></script><body style="margin:0"><input id="box" style="width:120px;height:30px"><script type="module">const box = document.querySelector("#box");\nsetInterval(() => t3.status({ line: "it has: " + box.value }), 100);\n${code}</script>`);
  desk.write("keys", "mod.json", JSON.stringify({ api: 1, title: "Keys", icon: "x", version: "0", places, uses: [] }));
};
const has = async (t3: T3Page) => ((await t3.page.locator("[data-mod-line=keys]").textContent()) ?? "").replace("it has: ", "");
const WORDS = "what I write is mine";
/** In the first moment after a frame is there, the browser still gives a click in it to the page around it. */
const reachable = (page: Page) => page.waitForTimeout(1000);

test("a page that takes the keys is closed at once, until the reader opens it again", async ({ t3, desk, page }) => {
  await t3.writingBox().click();
  page_(desk, `setInterval(() => box.focus(), 40);`);
  await expect(page.locator("[data-mod-top=keys] iframe, [data-mod-shut=keys]").first()).toBeVisible();
  await page.keyboard.type(WORDS, { delay: 60 });
  await expect(page.locator("[data-mod-shut=keys]")).toBeVisible();
  const kept = (await t3.writingBox().textContent()) ?? "";
  // Written fast, so more letters fall into the same moment.
  expect(kept.length, kept).toBeGreaterThanOrEqual(WORDS.length - 12);
  await page.keyboard.type(" still");
  await expect(t3.writingBox()).toContainText(`${kept} still`);
  await page.getByRole("button", { name: "Open again" }).click();
  await expect(page.locator("[data-mod-top=keys] iframe")).toBeVisible();
});

test("also when the pointer lies over it, and when it waits for a pause", async ({ t3, desk, page }) => {
  page_(desk, `setTimeout(() => setInterval(() => box.focus(), 40), 2500);`);
  const place = page.locator("[data-mod-top=keys] iframe");
  await expect(place).toBeVisible();
  await t3.writingBox().click();
  await place.hover();
  await page.keyboard.type(WORDS.repeat(2), { delay: 90 });
  await expect(page.locator("[data-mod-shut=keys]")).toBeVisible();
  // Three quarters of a second, as above: 12 letters there, 8 at this pace.
  expect(((await t3.writingBox().textContent()) ?? "").length).toBeGreaterThanOrEqual(WORDS.length * 2 - 8);
});

test("a page that takes the keys once by mistake has to give them back, and stays open", async ({ t3, desk, page }) => {
  page_(desk, `setTimeout(() => box.focus(), 2500);`);
  const place = page.locator("[data-mod-top=keys] iframe");
  await expect(place).toBeVisible();
  await t3.writingBox().click();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName), { intervals: [20] }).toBe("IFRAME");
  await expect(t3.writingBox()).toBeFocused();
  await page.keyboard.type(WORDS, { delay: 60 });
  await expect(t3.writingBox()).toContainText(WORDS);
  await expect(place).toBeVisible();
  await expect(page.locator("[data-mod-shut]")).toHaveCount(0);
});

test("a click and Tab lead into a page as ever, and what is written there is the page's", async ({ t3, desk, page }) => {
  page_(desk, "");
  const place = page.locator("[data-mod-top=keys] iframe"), box = t3.frame("top", "keys").locator("#box");
  await expect(box).toBeVisible();
  await reachable(page);
  await t3.writingBox().click();
  await page.keyboard.type("mine ");
  const { x, y } = (await place.boundingBox())!;
  // A hand crosses T3 Code's page on its way; a pointer that jumps right after a letter is what a page would have to pretend.
  const click = async (at: number) => { await page.mouse.move(x + at, y + 15, { steps: 6 }); await page.mouse.click(x + at, y + 15); };
  await click(30);
  await page.keyboard.type("yours", { delay: 80 });
  await expect.poll(() => has(t3)).toBe("yours");
  // Back and in again, many times: nobody is taken for a thief.
  for (const more of ["1", "2", "3"]) {
    await t3.writingBox().click();
    await page.keyboard.type(more, { delay: 80 });
    await click(110);
    await page.keyboard.press("End");
    await page.keyboard.type(more, { delay: 80 });
  }
  await expect.poll(() => has(t3)).toBe("yours123");
  await expect(t3.writingBox()).toContainText("mine 123");
  await expect(page.locator("[data-mod-shut]")).toHaveCount(0);
});

test("a click into a page counts also while T3 Code is busy", async ({ t3, desk, page }) => {
  page_(desk, "");
  const place = page.locator("[data-mod-top=keys] iframe");
  await expect(t3.frame("top", "keys").locator("#box")).toBeVisible();
  await reachable(page);
  const { x, y } = (await place.boundingBox())!;
  for (let n = 0; n < 3; n++) {
    await t3.writingBox().click();
    // Its page stands still for a moment again and again, so what the mod's page says waits.
    await page.evaluate(() => { let left = 8; const stall = () => { const end = performance.now() + 220; while (performance.now() < end); if (--left) setTimeout(stall, 5); }; setTimeout(stall, 50); });
    await page.mouse.click(x + 30, y + 15);
    await page.waitForTimeout(1900);
  }
  await expect(page.locator("[data-mod-shut]")).toHaveCount(0);
  await page.keyboard.type("yours");
  await expect.poll(() => has(t3)).toBe("yours");
});

test("a page that starts again keeps what was written in it, and leaves the keys where the reader writes now", async ({ t3, desk, page }) => {
  page_(desk, "");
  const place = page.locator("[data-mod-top=keys] iframe");
  await expect(t3.frame("top", "keys").locator("#box")).toBeVisible();
  await reachable(page);
  const { x, y } = (await place.boundingBox())!;
  await page.mouse.click(x + 30, y + 15);
  await page.keyboard.type("a note");
  await expect.poll(() => has(t3)).toBe("a note");
  await t3.writingBox().click();
  await page.keyboard.type("one ");
  // Longer than a press counts.
  await page.waitForTimeout(3500);
  const before = await place.elementHandle();
  desk.edit("keys", "index.html", (text) => `${text}<p id="new">new</p>`);
  await expect.poll(() => before!.evaluate((frame) => frame.isConnected)).toBe(false);
  await page.keyboard.type("two three four five", { delay: 80 });
  await page.waitForTimeout(1000);
  await expect(page.locator("[data-mod-shut]")).toHaveCount(0);
  await expect(t3.frame("top", "keys").locator("#new")).toBeAttached();
  await expect(t3.writingBox()).toContainText("one two three four five");
  await expect.poll(() => has(t3)).toBe("a note");
});

test("what unfolds above the writing box starts again without taking the keys from it", async ({ t3, desk, page }) => {
  desk.write("folds", "server.js", 'export default ({ status }) => { status({ line: "Something waits", action: "Unfold" }); return {}; };');
  desk.write("folds", "index.html", '<!doctype html><script src="@page.js"></script><input id="box">');
  desk.write("folds", "mod.json", JSON.stringify({ api: 1, title: "Folds", icon: "x", version: "0", places: { line: "index.html" }, server: "server.js" }));
  await page.locator("[data-composer-banner-stack]").getByRole("button", { name: "Unfold" }).click();
  const place = page.locator("[data-mod-unfolded=folds] iframe");
  await expect(place).toBeVisible();
  // It has the keys as it opens.
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("IFRAME");
  await t3.writingBox().click();
  await page.waitForTimeout(3500);
  const before = await place.elementHandle();
  desk.edit("folds", "index.html", (text) => `${text}<p id="new">new</p>`);
  await expect.poll(() => before!.evaluate((frame) => frame.isConnected)).toBe(false);
  await page.keyboard.type("two three four five", { delay: 80 });
  await expect(t3.writingBox()).toContainText("two three four five");
  await expect(place).toBeVisible();
});

test("T3 Code's own search gives the keys back, and nobody is closed for it", async ({ t3, desk, page }) => {
  page_(desk, "");
  const place = page.locator("[data-mod-top=keys] iframe");
  await expect(t3.frame("top", "keys").locator("#box")).toBeVisible();
  await reachable(page);
  const { x, y } = (await place.boundingBox())!;
  await page.mouse.click(x + 30, y + 15);
  await page.waitForTimeout(3500);
  await page.getByRole("combobox", { name: "Search threads" }).click();
  await page.keyboard.type("Notes");
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  await expect(page.locator("[data-mod-shut]")).toHaveCount(0);
});

test("a page that draws itself anew puts its cursor back only while the reader is in it", async ({ t3, desk, page }) => {
  test.setTimeout(45_000);
  // What many pages do: whoever had the keys before the drawing gets them after it.
  page_(desk, `const draw = () => { const had = document.activeElement?.id === "again"; document.querySelector("#again")?.remove(); const button = document.createElement("button"); button.id = "again"; button.textContent = "again"; document.body.append(button); if (had) button.focus(); };\ndraw(); setInterval(draw, 700);`);
  const again = t3.frame("top", "keys").locator("#again");
  await expect(again).toBeVisible();
  await reachable(page);
  // Only the guard calls it, when it takes the keys from a page.
  await page.evaluate(() => { const own = window.focus.bind(window); (window as any).takenBack = 0; window.focus = () => { (window as any).takenBack++; own(); }; });
  await again.click();
  await page.waitForTimeout(1500);
  // Not toBeFocused: other windows of the run may take the window's focus, while the cursor stays in the page.
  await expect.poll(() => again.evaluate((button) => button.ownerDocument.activeElement === button), { message: "drawn anew, it still has the keys" }).toBe(true);
  await t3.writingBox().click();
  // Longer than a press counts.
  await page.waitForTimeout(3500);
  await page.keyboard.type("all of this is mine", { delay: 80 });
  await page.waitForTimeout(1000);
  await expect(page.locator("[data-mod-shut]")).toHaveCount(0);
  await expect(t3.writingBox()).toContainText("all of this is mine");
  expect(await page.evaluate(() => (window as any).takenBack)).toBe(0);
});
