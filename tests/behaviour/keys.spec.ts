/** What the reader writes in T3 Code reaches T3 Code, whatever a plugin's page tries. No window.focus() here: it takes the keys from the checks beside this one, too. */
import { type Desk, expect, type T3Page, test } from "../support/desk.ts";

const page_ = (desk: Desk, code: string, places: object = { top: "index.html" }) => {
  desk.write("keys", "index.html", `<!doctype html><script src="@page.js"></script><body style="margin:0"><input id="box" style="width:120px;height:30px"><script type="module">const box = document.querySelector("#box");\nsetInterval(() => t3.status({ line: "it has: " + box.value }), 100);\n${code}</script>`);
  desk.write("keys", "plugin.json", JSON.stringify({ api: 1, title: "Keys", icon: "x", version: "0", places, uses: [] }));
};
const has = async (t3: T3Page) => ((await t3.page.locator("[data-plugin-line=keys]").textContent()) ?? "").replace("it has: ", "");
const WORDS = "what I write is mine";

test("a page that takes the keys is closed at once, until the reader opens it again", async ({ t3, desk, page }) => {
  await t3.writingBox().click();
  page_(desk, `setInterval(() => box.focus(), 40);`);
  await expect(page.locator("[data-plugin-top=keys] iframe, [data-plugin-shut=keys]").first()).toBeVisible();
  await page.keyboard.type(WORDS, { delay: 60 });
  await expect(page.locator("[data-plugin-shut=keys]")).toBeVisible();
  const kept = (await t3.writingBox().textContent()) ?? "";
  expect(kept.length, kept).toBeGreaterThanOrEqual(WORDS.length - 6);
  await page.keyboard.type(" still");
  await expect(t3.writingBox()).toContainText(`${kept} still`);
  await page.getByRole("button", { name: "Open again" }).click();
  await expect(page.locator("[data-plugin-top=keys] iframe")).toBeVisible();
});

test("also when the pointer lies over it, and when it waits for a pause", async ({ t3, desk, page }) => {
  page_(desk, `setTimeout(() => setInterval(() => box.focus(), 40), 2500);`);
  const place = page.locator("[data-plugin-top=keys] iframe");
  await expect(place).toBeVisible();
  await t3.writingBox().click();
  await place.hover();
  await page.keyboard.type(WORDS.repeat(2), { delay: 90 });
  await expect(page.locator("[data-plugin-shut=keys]")).toBeVisible();
  expect(((await t3.writingBox().textContent()) ?? "").length).toBeGreaterThanOrEqual(WORDS.length * 2 - 6);
});

test("a click and Tab lead into a page as ever, and what is written there is the page's", async ({ t3, desk, page }) => {
  page_(desk, "");
  const place = page.locator("[data-plugin-top=keys] iframe"), box = t3.frame("top", "keys").locator("#box");
  await expect(box).toBeVisible();
  await t3.writingBox().click();
  await page.keyboard.type("mine ");
  const { x, y } = (await place.boundingBox())!;
  await page.mouse.click(x + 30, y + 15);
  await page.keyboard.type("yours", { delay: 80 });
  await expect.poll(() => has(t3)).toBe("yours");
  // Back and in again, many times: nobody is taken for a thief.
  for (const more of ["1", "2", "3"]) {
    await t3.writingBox().click();
    await page.keyboard.type(more, { delay: 80 });
    await page.mouse.click(x + 110, y + 15);
    await page.keyboard.press("End");
    await page.keyboard.type(more, { delay: 80 });
  }
  await expect.poll(() => has(t3)).toBe("yours123");
  await expect(t3.writingBox()).toContainText("mine 123");
  await expect(page.locator("[data-plugin-shut]")).toHaveCount(0);
});

test("a click into a page counts also while T3 Code is busy", async ({ t3, desk, page }) => {
  page_(desk, "");
  const place = page.locator("[data-plugin-top=keys] iframe");
  await expect(t3.frame("top", "keys").locator("#box")).toBeVisible();
  const { x, y } = (await place.boundingBox())!;
  for (let n = 0; n < 3; n++) {
    await t3.writingBox().click();
    // Its page stands still for a moment again and again, so what the plugin's page says waits.
    await page.evaluate(() => { let left = 8; const stall = () => { const end = performance.now() + 220; while (performance.now() < end); if (--left) setTimeout(stall, 5); }; setTimeout(stall, 50); });
    await page.mouse.click(x + 30, y + 15);
    await page.waitForTimeout(1900);
  }
  await expect(page.locator("[data-plugin-shut]")).toHaveCount(0);
  await page.keyboard.type("yours");
  await expect.poll(() => has(t3)).toBe("yours");
});
