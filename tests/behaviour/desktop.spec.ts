/** What only the desktop app does: it loads a new page by itself, and shows a thread in a window of its own. */
import path from "node:path";
import { installPage } from "../../cli/install-page.ts";
import { Home } from "../../hub/home.ts";
import { expect, test, T3Page, world } from "../support/desk.ts";

test.skip(({ surface }) => surface !== "desktop", "a browser has neither");

test("a new page reloads the window by itself, and what was half written is still there", async ({ t3, desk, front, page }) => {
  await t3.writingBox().click();
  await page.keyboard.type("half a message");
  await expect(t3.entry("inbox")).toBeVisible();
  // Exactly as `update` does it.
  installPage(new Home(path.dirname(front.folder)), world().ours, { repository: "", tag: "v0.0.0", commit: "x" }, "x");
  front.connect({ hub: desk.hubUrl, key: desk.key });
  await expect.poll(() => t3.stillHere().catch(() => true)).toBe(false);
  await expect(t3.entry("inbox")).toBeVisible();
  await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
  await expect(t3.writingBox()).toContainText("half a message");
});

test("plugins work in a thread's own window", async ({ t3, desk, page }) => {
  const opened = page.context().waitForEvent("page");
  await t3.row("card").locator("[data-sidebar-row]").click({ button: "right" });
  await page.getByRole("menuitem", { name: "window" }).click();
  const apart = new T3Page(await opened, t3.url);
  await expect(apart.page.locator("[data-plugin-line=inbox]")).toHaveText("2 questions wait for you");
  const card = apart.frame("card", "inbox");
  await expect(card.getByRole("button", { name: "Second" })).toBeVisible();
  // As high as its content: the card has told its height, and T3 Code's theme has reached it.
  await expect.poll(async () => (await apart.page.locator("[data-plugin-card=inbox]").boundingBox())!.height).toBeLessThan(118);
  await card.getByRole("button", { name: "Second" }).click();
  await expect(apart.page.locator("[data-plugin-line=inbox]")).toHaveText("1 question waits for you");
  expect(desk.readData("inbox", "name.json").answer).toBe("Second");
});
