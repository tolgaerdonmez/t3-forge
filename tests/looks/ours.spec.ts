/** How our parts look, against approved pictures. T3 Code around them may change; ours should follow only on purpose. */
import type { Locator } from "@playwright/test";
import { expect, test, type T3Page } from "../support/desk.ts";

test.use({ plugins: ["inbox", "families"], thread: "alpha1", contextOptions: { reducedMotion: "reduce" } });
const PARTS: Record<string, (t3: T3Page) => Locator> = {
  menus: ({ page }) => page.locator("[data-plugin-controls]"),
  lead: (t3) => t3.row("alpha"),
  "member, open": (t3) => t3.row("alpha1"),
  "member, waiting": (t3) => t3.row("alpha2"),
  line: ({ page }) => page.locator("[data-composer-banner-stack]"),
  entries: ({ page }) => page.getByRole("navigation", { name: "Plugins" }),
  card: ({ page }) => page.locator("[data-plugin-card]"),
  panel: ({ page }) => page.locator("[data-plugin-panel]"),
};
const CLOSE = { maxDiffPixels: 20, threshold: 0.01 };
for (const scheme of ["light", "dark"] as const)
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });
    test(`our parts, ${scheme}`, async ({ t3, page }) => {
      await expect(page.locator("li[data-plugin-row]")).toHaveCount(7);
      await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
      await t3.entry("inbox").click();
      await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
      await page.mouse.move(640, 4);
      await t3.rowsRest();
      // The usual tolerance for colors is wider than the step from a row to the open row.
      for (const [name, part] of Object.entries(PARTS)) await expect.soft(part(t3)).toHaveScreenshot(`${name}, ${scheme}.png`, CLOSE);
    });
    // Apart from the others: it moves what is below it.
    test(`the top of the sidebar, ${scheme}`, async ({ t3, desk, page }) => {
      desk.write("tiles", "top.html", `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="padding: 0 4px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px"><button>One</button><button>Two</button>`);
      desk.write("tiles", "plugin.json", JSON.stringify({ api: 1, title: "Tiles", icon: "x", version: "0", places: { top: "top.html" } }));
      await expect(t3.frame("top", "tiles").getByRole("button", { name: "Two" })).toBeVisible();
      await expect(page.locator("[data-plugin-tops]")).toHaveScreenshot(`top, ${scheme}.png`, CLOSE);
    });
  });
