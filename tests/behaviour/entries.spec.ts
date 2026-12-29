/** A mod's button at the bottom of the sidebar, in T3 Code's own row and like T3 Code's own. */
import { expect, test } from "../support/desk.ts";

const EMPTY = `<!doctype html><script src="@page.js"></script><p>here</p>`;

test("it stands in T3 Code's row and is made like its neighbours", async ({ t3, page }) => {
  const ours = t3.entry("inbox"), settings = page.locator("[data-sidebar=footer]").getByRole("button", { name: "Settings" });
  await expect(ours).toHaveAccessibleName("Inbox (2)");
  const look = (button: typeof ours) => button.evaluate((element) => {
    const box = element.getBoundingClientRect(), icon = element.querySelector("svg")!, drawn = icon.getBoundingClientRect(), style = getComputedStyle(element);
    return { width: box.width, height: box.height, y: box.y, icon: [drawn.width, drawn.height, drawn.x - box.x, drawn.y - box.y], color: getComputedStyle(icon).color, stroke: getComputedStyle(icon).strokeWidth, background: style.backgroundColor, radius: style.borderRadius, padding: style.padding, cursor: style.cursor };
  });
  await page.mouse.move(640, 4);
  await page.waitForTimeout(300);
  expect(await look(ours)).toEqual(await look(settings));
  const gap = async (left: typeof ours, right: typeof ours) => { const [a, b] = [(await left.boundingBox())!, (await right.boundingBox())!]; return b.x - a.x - a.width; };
  // T3 Code's own buttons, without ours; since 0.1.18 its last one follows Usage.
  const ownButtons = page.locator("[data-sidebar=footer] [data-size=icon]:not([data-mod-entry])");
  const [first, second] = await ownButtons.all(), last = ownButtons.last();
  expect(await gap(last, ours)).toBe(await gap(first!, second!));
  // Under the pointer, too.
  await settings.hover();
  await page.waitForTimeout(300);
  const theirs = await look(settings);
  await ours.hover();
  await page.waitForTimeout(300);
  expect(await look(ours)).toEqual(theirs);
  await expect(page.locator("[data-slot=tooltip-popup]").filter({ hasText: "Inbox (2)" })).toBeVisible();
});

test("the number is on the icon, as long as something waits", async ({ t3, desk }) => {
  const badge = t3.entry("inbox").locator("[data-mod-count]");
  await expect(badge).toHaveText("2");
  const [box, button] = [(await badge.boundingBox())!, (await t3.entry("inbox").boundingBox())!];
  expect(box.x + box.width).toBeLessThanOrEqual(button.x + button.width);
  expect(box.y).toBeGreaterThanOrEqual(button.y);
  desk.write("inbox", "server.js", "export default ({ status }) => { status({ count: 120 }); };");
  await expect(badge).toHaveText("99+");
  await expect(t3.entry("inbox")).toHaveAccessibleName("Inbox (120)");
  desk.write("inbox", "server.js", "export default ({ status }) => { status({}); };");
  await expect(badge).toHaveCount(0);
  await expect(t3.entry("inbox")).toHaveAccessibleName("Inbox");
});

test("its menu opens each place, also by the keyboard", async ({ t3, page }) => {
  await t3.openIn("inbox", "in the panel");
  await expect(page.locator("[data-mod-panel=inbox]")).toBeVisible();
  await t3.openIn("inbox", "as a page");
  await expect(page.locator("[data-mod-page=inbox]")).toBeVisible();
  await t3.entry("inbox").click();
  await expect(page.locator("[data-mod-page]")).toHaveCount(0);
  await t3.entry("inbox").focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Open in a window" }).click();
  await expect(page.locator("[data-mod-modal=inbox]")).toBeVisible();
});

test("it stays beside Back on T3 Code's other pages, where a decision may come, too", async ({ t3, page }) => {
  await page.locator("[data-sidebar=footer]").getByRole("button", { name: "Pull requests" }).click();
  const back = page.locator("[data-sidebar=footer]").getByRole("button", { name: "Back" });
  await expect(back).toBeVisible();
  await expect(t3.entry("inbox")).toBeVisible();
  await expect(t3.entry("inbox")).toHaveCount(1);
  await back.click();
  await expect(t3.entry("inbox")).toBeVisible();
});

test("many of them go on in a second line, and T3 Code's own stay where they are", async ({ t3, desk, page }) => {
  const own = page.locator("[data-sidebar=footer]").getByRole("button", { name: "Settings" }), before = (await own.boundingBox())!;
  for (let i = 0; i < 12; i++) { desk.write(`more${i}`, "a.html", EMPTY); desk.write(`more${i}`, "mod.json", JSON.stringify({ api: 1, title: `More ${i}`, icon: "box", version: "1", places: { panel: "a.html" } })); }
  await expect(page.locator("[data-mod-entry]")).toHaveCount(13);
  const side = (await page.locator("[data-sidebar=footer]").boundingBox())!, boxes = await page.locator("[data-mod-entry]").evaluateAll((all) => all.map((one) => { const { x, y, width, right, bottom } = one.getBoundingClientRect(); return { x, y, width, right, bottom }; }));
  expect((await own.boundingBox())!.x).toBe(before.x);
  for (const box of boxes) { expect(box.width).toBe(32); expect(box.right).toBeLessThanOrEqual(side.x + side.width); expect(box.bottom).toBeLessThanOrEqual(side.y + side.height); }
  expect(new Set(boxes.map((box) => box.y)).size).toBeGreaterThan(1);
  await t3.entry("more11").click();
  await expect(page.locator("[data-mod-panel=more11]")).toBeVisible();
});
