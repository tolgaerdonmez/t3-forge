/** The README's pictures: T3 Code's page with the samples in it. Made by `node tests/pictures/make.ts`, never compared. */
import fs from "node:fs";
import path from "node:path";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { ROOT } from "../../cli/run.ts";
import { expect, SAMPLES, test } from "../support/desk.ts";

test.use({ plugins: ["inbox", "families", "plan"], thread: "alpha1", viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, contextOptions: { reducedMotion: "reduce" } });
const file = (name: string) => path.join(ROOT, "docs/pictures", `${name}.png`);
for (const scheme of ["light", "dark"] as const)
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });
    test(`pictures, ${scheme}`, async ({ t3, desk, page }) => {
      await expect(page.locator("li[data-plugin-row]")).toHaveCount(7);
      await expect(t3.frame("card", "inbox").getByRole("button", { name: "First" })).toBeVisible();
      await t3.entry("plan").click();
      await expect(t3.frame("panel", "plan").getByText("Move the shop")).toBeVisible();
      await page.mouse.move(640, 4);
      await t3.rowsRest();
      await page.screenshot({ path: file(`overview-${scheme}`), animations: "disabled", caret: "hide" });
      const from = path.join(desk.home, "elsewhere"), manifest = path.join(from, "plugin.json");
      fs.cpSync(path.join(SAMPLES, "inbox"), from, { recursive: true });
      fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest, "utf8")), title: "Reviews", uses: ["threads", "network:api.example.org"] }));
      ask(new Home(desk.home), "reviews", from, "https://github.com/someone/reviews");
      await page.locator("[data-plugin-ask=reviews]").click();
      await expect(page.locator("[data-plugin-question=reviews]")).toBeVisible();
      await page.screenshot({ path: file(`question-${scheme}`), animations: "disabled", caret: "hide" });
    });
  });
