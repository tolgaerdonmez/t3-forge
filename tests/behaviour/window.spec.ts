/** The window in the middle, and the line above the writing box that belongs to one thread. */
import { expect, test, world } from "../support/desk.ts";

test("the small button in the entry opens the window; Escape, ✕ and a click outside close it", async ({ t3, page }) => {
  const button = page.getByRole("button", { name: "Open Questions in a window" }), modal = page.locator("[data-plugin-modal=inbox]"), inside = t3.frame("modal", "inbox");
  const [box, entry] = [(await button.boundingBox())!, (await t3.entry("inbox").boundingBox())!];
  expect(box.x).toBeGreaterThan(entry.x + entry.width / 2);
  await button.click();
  await expect(inside.getByText("Release today or on Monday?")).toBeVisible();
  await expect(page.locator("[data-plugin-panel]")).toHaveCount(0);
  // The keys are the page's at once.
  await expect.poll(() => inside.locator("body").evaluate(() => document.hasFocus())).toBe(true);
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  // T3 Code gives the keys to its writing box whenever its window gets them back.
  await expect(t3.writingBox()).toBeFocused();
  await button.click();
  await modal.getByRole("button", { name: "Close" }).click();
  await expect(modal).toHaveCount(0);
  await button.click();
  await expect(inside.getByText("Release today or on Monday?")).toBeVisible();
  await page.mouse.click(8, 300);
  await expect(modal).toHaveCount(0);
  expect(await t3.stillHere()).toBe(true);
});

test("what was typed in the window is there again, and the reader's own message, too", async ({ t3, desk, page }) => {
  desk.write("typing", "plugin.json", JSON.stringify({ api: 1, title: "Typing", icon: "T", version: "1", places: { modal: "big.html" } }));
  desk.write("typing", "big.html", `<script src="@page.js"></script><textarea id="words"></textarea><p id="esc">no</p><script type="module">words.onkeydown = (event) => { if (event.key === "Escape" && words.value === "own") { event.preventDefault(); esc.textContent = "used"; words.value = ""; } };</script>`);
  await t3.writingBox().click();
  await page.keyboard.type("half a message");
  await t3.entry("typing").click();
  const words = t3.frame("modal", "typing").locator("#words");
  await words.fill("own");
  await words.press("Escape");
  await expect(t3.frame("modal", "typing").locator("#esc")).toHaveText("used");
  await words.pressSequentially("half a thought");
  await words.press("Escape");
  await expect(page.locator("[data-plugin-modal]")).toHaveCount(0);
  await expect(t3.writingBox()).toContainText("half a message");
  await t3.entry("typing").click();
  await expect(words).toHaveValue("half a thought");
});

test("Tab stays inside, and T3 Code's shortcuts sleep behind the window", async ({ t3, page }) => {
  await page.getByRole("button", { name: "Open Questions in a window" }).click();
  const modal = page.locator("[data-plugin-modal=inbox]");
  await expect(t3.frame("modal", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  const inside = t3.frame("modal", "inbox"), close = modal.getByRole("button", { name: "Close" });
  for (const key of ["Tab", "Shift+Tab"]) {
    let rounds = 0;
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press(key);
      await expect.poll(() => page.evaluate(() => document.activeElement!.closest("[data-plugin-modal]") !== null)).toBe(true);
      if (await close.evaluate((button) => button === document.activeElement)) rounds++;
    }
    expect(rounds).toBeGreaterThan(1);
  }
  await expect(inside.getByRole("button", { name: "First" })).toBeVisible();
  await modal.getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(t3.entry("inbox")).toBeVisible();
});

test.describe("lines", () => {
  test("a thread with a line of its own shows that one, and tells the plugin from where it was opened", async ({ t3, desk, page }) => {
    const { threads } = world();
    desk.write("counts", "plugin.json", JSON.stringify({ api: 1, title: "Counts", icon: "C", version: "1", places: { panel: "index.html" }, server: "server.js" }));
    desk.write("counts", "index.html", `<script src="@page.js"></script><p id="from">?</p><script type="module">let n = 0; t3.onOpen(({ thread }) => { from.textContent = ++n + " " + (thread?.threadId ?? "all"); });</script>`);
    desk.write("counts", "server.js", `export default ({ status }) => { status({ count: 3, line: "for all", threads: { ${JSON.stringify(threads.notes)}: { line: "for notes", action: "Look" }, ${JSON.stringify(threads.login)}: {} } }); };`);
    const line = page.locator("[data-plugin-line=counts]"), from = t3.frame("panel", "counts").locator("#from"), stack = page.locator("[data-composer-banner-stack]");
    await expect(line).toHaveText("for all");
    await t3.entry("counts").click();
    await expect(from).toHaveText("1 all");
    await t3.row("notes").click();
    await expect(line).toHaveText("for notes");
    await stack.getByRole("button", { name: "Look" }).click();
    // Open already: it hears it, and stays the same page.
    await expect(from).toHaveText(`2 ${threads.notes}`);
    await expect(t3.entry("counts")).toHaveAttribute("aria-pressed", "true");
    await t3.rowsRest();
    await t3.row("login").click();
    await expect(page).toHaveURL(new RegExp(encodeURIComponent(threads.login)));
    await expect(t3.writingBox()).toBeVisible();
    await expect(line).toHaveCount(0);
  });
});
