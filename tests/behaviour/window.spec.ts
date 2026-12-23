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
  // (A desktop window nobody sees says no to document.hasFocus() in there.)
  await expect(modal.locator("iframe")).toBeFocused();
  await t3.hearsKeys("modal", "inbox");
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
  await words.evaluate(() => void t3.close());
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
  await t3.hearsKeys("modal", "inbox");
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
  test("a line file unfolds above the writing box, grows with its content up to a limit, and folds again", async ({ t3, desk, page }) => {
    const { threads } = world(), stack = page.locator("[data-composer-banner-stack]"), here = t3.frame("unfolded", "counts"), box = page.locator("[data-plugin-unfolded=counts]"), high = async () => (await box.boundingBox())!.height;
    desk.write("counts", "plugin.json", JSON.stringify({ api: 1, title: "Counts", icon: "C", version: "1", places: { panel: "index.html", line: "line.html" }, server: "server.js" }));
    desk.write("counts", "index.html", `<script src="@page.js"></script><p id="from">?</p><script type="module">t3.onOpen(({ thread }) => { from.textContent = thread?.threadId ?? "all"; });</script>`);
    desk.write("counts", "line.html", `<script src="@page.js"></script><body style="margin:0"><p id="from">?</p><div id="room"></div><button onclick="room.style.height = '2000px'">more</button><button onclick="t3.open('panel')">right</button><button onclick="t3.close()">close</button><script type="module">t3.onOpen(({ thread }) => { from.textContent = thread?.threadId ?? "all"; });</script>`);
    desk.write("counts", "server.js", `export default ({ status }) => { status({ line: "for all", threads: { ${JSON.stringify(threads.card)}: { line: "for this", action: "Look" } } }); };`);
    await stack.getByRole("button", { name: "Look" }).click();
    await expect(here.locator("#from")).toHaveText(threads.card);
    await expect(page.locator("[data-plugin-panel]")).toHaveCount(0);
    const small = await high();
    expect(small).toBeLessThan(160);
    await here.getByRole("button", { name: "more" }).click();
    await expect.poll(high).toBeGreaterThan(small + 100);
    expect(await high()).toBeLessThanOrEqual(462);
    await expect(t3.writingBox()).toBeInViewport();
    await here.getByRole("button", { name: "right" }).click();
    await expect(t3.frame("panel", "counts").locator("#from")).toHaveText(threads.card);
    await here.locator("body").press("Escape");
    await expect(box).toHaveCount(0);
  });
  test("pictures a page brings are shown large, also over the window, and addresses elsewhere are refused", async ({ t3, desk, page }) => {
    const dot = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect width='400' height='300' fill='teal'/%3E%3C/svg%3E";
    desk.write("show", "plugin.json", JSON.stringify({ api: 1, title: "Show", icon: "S", version: "1", places: { modal: "a.html" } }));
    desk.write("show", "a.html", `<script src="@page.js"></script><button>first</button><button id="go">go</button><p id="out"></p><script type="module">go.onclick = () => t3.pictures([{ src: ${JSON.stringify(dot)}, name: "One" }, { src: ${JSON.stringify(dot)}, name: "Two" }], 1); out.textContent = await t3.pictures([{ src: "https://example.org/a.png" }]).catch((error) => error.message);</script>`);
    await t3.entry("show").click();
    const inside = t3.frame("modal", "show"), large = page.getByRole("dialog", { name: "Expanded image preview" });
    await expect(inside.locator("#out")).toContainText("data:image/");
    await t3.windowStands();
    await inside.locator("#go").click();
    await expect(large).toContainText("Two (2/2)");
    await expect(large.getByRole("button", { name: "Close image preview" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(large).toContainText("One (1/2)");
    // Escape and a click beside it close the picture, not the window under it.
    await page.keyboard.press("Escape");
    await expect(large).toHaveCount(0);
    // The keys are where they were, not at the page's beginning.
    await expect.poll(() => inside.locator("body").evaluate(() => document.activeElement?.id)).toBe("go");
    await inside.locator("#go").click();
    await expect(large).toBeVisible();
    await page.mouse.click(6, 400);
    await expect(large).toHaveCount(0);
    await expect(inside.locator("#go")).toBeVisible();
    await expect.poll(() => inside.locator("body").evaluate(() => document.hasFocus())).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-plugin-modal]")).toHaveCount(0);
  });
});

for (const colorScheme of ["light", "dark"] as const) test.describe(`${colorScheme} surroundings`, () => {
  test.use({ colorScheme, surface: "browser" });
  test("what is unfolded has no surface of its own", async ({ desk, t3, page }) => {
    const box = page.locator("[data-plugin-unfolded=bare]");
    desk.write("bare", "plugin.json", JSON.stringify({ api: 1, title: "Bare", icon: "B", version: "1", places: { line: "line.html" }, server: "server.js" }));
    desk.write("bare", "line.html", `<link rel="stylesheet" href="@base.css"><script src="@page.js"></script><p id="up">nothing here</p>`);
    desk.write("bare", "server.js", `export default ({ status }) => { status({ line: "bare", action: "Look" }); };`);
    await page.locator("[data-composer-banner-stack]").getByRole("button", { name: "Look" }).click();
    await expect(t3.frame("unfolded", "bare").locator("#up")).toBeVisible();
    // The same color right above the page, in T3 Code's own part, and in it.
    const color = async (down: number) => { const { x, y } = (await box.boundingBox())!; return (await page.screenshot({ clip: { x: Math.round(x) + 2, y: Math.round(y) + down, width: 1, height: 1 } })).toString("base64"); };
    await expect.poll(async () => (await color(4)) === (await color(-3))).toBe(true);
  });
});
