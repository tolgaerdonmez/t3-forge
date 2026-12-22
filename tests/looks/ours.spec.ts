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
      for (const [name, part] of Object.entries(PARTS)) await expect.soft(part(t3)).toHaveScreenshot(`${name}, ${scheme}.png`, { maxDiffPixels: 20, threshold: 0.01 });
    });
  });
