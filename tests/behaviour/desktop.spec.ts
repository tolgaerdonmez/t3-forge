/** What only the desktop app does: it loads a new page by itself, and shows a thread in a window of its own. */
import fs from "node:fs";
import path from "node:path";
import { installPage } from "../../cli/install-page.ts";
import { Home } from "../../hub/home.ts";
import { expect, test, T3Page, world } from "../support/desk.ts";

test.skip(({ surface }) => surface !== "desktop", "a browser has neither");

test("a new page reloads the window by itself, and what was half written is still there", async ({ t3, desk, front, page }) => {
  await t3.writingBox().click();
  await page.keyboard.type("half a message");
  await expect(t3.entry("inbox")).toBeVisible();
  // Exactly as `update` does it, from a user's folder with this hub's port and key.
  const root = path.dirname(front.folder);
  fs.writeFileSync(path.join(root, "config.json"), JSON.stringify({ port: Number(new URL(desk.hubUrl).port) }));
  fs.writeFileSync(path.join(root, "key"), desk.key);
  installPage(new Home(root), world().ours, { repository: "", tag: "v0.0.0", commit: "x" }, "x");
  await expect.poll(() => t3.stillHere().catch(() => true)).toBe(false);
  await expect(t3.entry("inbox")).toBeVisible();
  await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
  await expect(t3.writingBox()).toContainText("half a message");
});

const WHERE = '<!doctype html><script src="@page.js"></script><p id="out"></p><script type="module">t3.onContext(() => { out.textContent = decodeURIComponent(t3.thread?.threadId ?? "none"); });</script>';
test.describe("a thread's own window", () => {
  // The main window shows another thread all the time.
  test.use({ thread: "alpha1" });
  test("plugins work there", async ({ t3, desk, page }) => {
    const opened = page.context().waitForEvent("page");
    await t3.row("card").locator("[data-sidebar-row]").click({ button: "right" });
    await page.getByRole("menuitem", { name: "window" }).click();
    const apart = new T3Page(await opened, t3.url), card = apart.frame("card", "inbox"), line = apart.page.locator("[data-plugin-line=inbox]");
    await test.step("a card answers, as high as its content", async () => {
      await expect(card.getByRole("button", { name: "Second" })).toBeVisible();
      const content = () => card.locator("body").evaluate((body) => Math.ceil(body.getBoundingClientRect().height));
      await expect.poll(async () => Math.abs((await apart.page.locator("[data-plugin-card=inbox] iframe").boundingBox())!.height - (await content()))).toBeLessThanOrEqual(1);
      await expect(line).toHaveText("2 questions wait for you");
      await card.getByRole("button", { name: "Second" }).click();
      await expect(line).toHaveText("1 question waits for you");
      await expect(card.getByRole("button", { name: "Second" })).toHaveAttribute("aria-pressed", "true");
      expect(desk.readData("inbox", "name.json").answer).toBe("Second");
    });
    await test.step("it knows its thread", async () => {
      desk.write("inbox", "card.html", WHERE);
      await expect(card.locator("#out")).toHaveText(world().threads.card);
      await expect(t3.frame("card", "inbox").locator("#out")).toHaveText(world().threads.alpha1);
    });
    await test.step("what it opens is in the main window, which comes to the front", async () => {
      const list = apart.frame("unfolded", "inbox");
      await line.click();
      await expect(list.getByText("Release today or on Monday?")).toBeVisible();
      await list.locator("body").evaluate(() => void (window as any).t3.open("panel"));
      await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
      await expect.poll(() => page.evaluate(() => (window as any).cameToFront === true)).toBe(true);
    });
  });
  // T3 Code's server keeps a thread's browser tabs, and all checks share it. This is the thread they may stay in, see safety.spec.
  test("a press there opens an address", async ({ t3, desk, page }) => {
    const opened = page.context().waitForEvent("page");
    await t3.row("libraries").locator("[data-sidebar-row]").click({ button: "right" });
    await page.getByRole("menuitem", { name: "window" }).click();
    const apart = new T3Page(await opened, t3.url), card = apart.frame("card", "inbox");
    desk.edit("inbox", "plugin.json", (text) => JSON.stringify({ ...JSON.parse(text), uses: [...(JSON.parse(text).uses ?? []), "open-link"] }));
    desk.write("inbox", "card.html", '<!doctype html><script src="@page.js"></script><button id="go">Open</button><p id="out"></p><script type="module">go.onclick = () => t3.openLink("http://127.0.0.1:9/apart").then(() => "opened", (error) => error.message).then((text) => { out.textContent = text; });</script>');
    await expect(card.getByRole("button", { name: "Open" })).toBeVisible();
    // The press in the main window counts for 5 seconds.
    await new Promise((resolve) => setTimeout(resolve, 5500));
    await card.getByRole("button", { name: "Open" }).click();
    await expect(card.locator("#out")).toHaveText("opened");
  });
  test("a drawing beside the answer stands there with its styles", async ({ t3, desk, page }) => {
    desk.write("beside", "beside.css", ".box { display: block; width: 32px; height: 32px; background: rgb(200, 0, 0); }");
    desk.write("beside", "beside.js", 'export default { beside: () => `<b class="box"></b>` };');
    desk.write("beside", "plugin.json", JSON.stringify({ api: 1, title: "Beside", icon: "x", version: "0", places: { beside: "beside.js" } }));
    // First in the main window, so its styles were made there.
    await expect(page.locator("[data-plugin-drawing=beside] .box")).toHaveCSS("background-color", "rgb(200, 0, 0)");
    const opened = page.context().waitForEvent("page");
    await t3.row("libraries").locator("[data-sidebar-row]").click({ button: "right" });
    await page.getByRole("menuitem", { name: "window" }).click();
    await expect((await opened).locator("[data-plugin-drawing=beside] .box")).toHaveCSS("background-color", "rgb(200, 0, 0)");
  });
});
