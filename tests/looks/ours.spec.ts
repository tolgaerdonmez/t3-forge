/** How our parts look, against approved pictures. T3 Code around them may change; ours should follow only on purpose. */
import path from "node:path";
import type { Locator } from "@playwright/test";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { expect, SAMPLES, test, type T3Page } from "../support/desk.ts";

test.use({ mods: ["inbox", "families"], thread: "alpha1", contextOptions: { reducedMotion: "reduce" } });
// The usual tolerance for colors is wider than the step from a row to the open row.
const CLOSE = { maxDiffPixels: 20, threshold: 0.01 };
const PARTS: Record<string, (t3: T3Page) => Locator> = {
  lead: (t3) => t3.row("alpha"),
  "member, open": (t3) => t3.row("alpha1"),
  "member, waiting": (t3) => t3.row("alpha2"),
  line: ({ page }) => page.locator("[data-composer-banner-stack]"),
  entries: ({ page }) => page.getByRole("list", { name: "Mods" }),
  card: ({ page }) => page.locator("[data-mod-card]"),
  panel: ({ page }) => page.locator("[data-mod-panel]"),
};
for (const scheme of ["light", "dark"] as const)
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });
    test(`our parts, ${scheme}`, async ({ t3, desk, page }) => {
      await expect(page.locator("li[data-mod-row]")).toHaveCount(7);
      await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
      await t3.entry("inbox").click();
      await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
      await page.mouse.move(640, 4);
      // How long ago, or done and not looked at: both change from run to run, and have a check of their own.
      await page.addStyleTag({ content: '[slot="t3-time"] { display: inline-block !important; width: 3rem !important; visibility: hidden !important; }' });
      await t3.rowsRest();
      for (const [name, part] of Object.entries(PARTS)) await expect.soft(part(t3)).toHaveScreenshot(`${name}, ${scheme}.png`, CLOSE);
      // The one surface we draw ourselves in T3 Code's colors, over the chat.
      const line = page.locator('[data-mod-line="inbox"]'), above = page.locator("[data-mod-above]");
      await line.click();
      await expect(t3.frame("unfolded", "inbox").getByRole("button").first()).toBeVisible();
      await page.mouse.move(640, 4);
      await expect.soft(above).toHaveScreenshot(`line unfolded, ${scheme}.png`, CLOSE);
      await line.click();
      await expect(above).toHaveCount(0);
      // Unfolded, and with a choice that hides threads: then the button is marked.
      await t3.choose("Show", "Families");
      await expect.soft(page.locator("[data-mod-filter]")).toHaveScreenshot(`filter button, ${scheme}.png`, CLOSE);
      await t3.openMenus();
      await t3.menu("Show").click();
      await page.mouse.move(640, 4);
      await expect.soft(t3.menus()).toHaveScreenshot(`menus, ${scheme}.png`, CLOSE);
      await page.keyboard.press("Escape");
      await expect(t3.menus()).toHaveCount(0);
      await t3.choose("Show", "All threads");
      ask(new Home(desk.home), "plan", path.join(SAMPLES, "plan"), "https://example.org/plan#1");
      const waits = page.getByRole("group", { name: "Mods that wait for you" });
      await expect.soft(waits).toHaveScreenshot(`waits, ${scheme}.png`, CLOSE);
      await waits.getByRole("button").click();
      await expect.soft(page.locator("[data-mod-question=plan]")).toHaveScreenshot(`question, ${scheme}.png`, CLOSE);
    });
    // Apart from the others: it moves what is below it.
    test(`the top of the sidebar, ${scheme}`, async ({ t3, desk, page }) => {
      desk.write("tiles", "top.html", `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="padding: 0 4px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px"><button>One</button><button>Two</button>`);
      desk.write("tiles", "mod.json", JSON.stringify({ api: 1, title: "Tiles", icon: "x", version: "0", places: { top: "top.html" } }));
      await expect(t3.frame("top", "tiles").getByRole("button", { name: "Two" })).toBeVisible();
      await expect(page.locator("[data-mod-tops]")).toHaveScreenshot(`top, ${scheme}.png`, CLOSE);
    });
  });
