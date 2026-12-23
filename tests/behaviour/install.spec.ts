/** Somebody else's plugin comes in: an agent brings it, the user presses. */
import fs from "node:fs";
import path from "node:path";
import { ask, readAsks } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { expect, SAMPLES, test } from "../support/desk.ts";

test("a plugin an agent brings runs only after the user's press", async ({ t3, desk, page }) => {
  const home = new Home(desk.home), from = path.join(desk.home, "elsewhere"), bring = () => ask(home, "plan", from, "https://example.org/plan#1"), question = page.locator("[data-plugin-question=plan]"), waits = page.locator("[data-plugin-ask=plan]");
  fs.cpSync(path.join(SAMPLES, "plan"), from, { recursive: true });
  await t3.writingBox().click();
  await page.keyboard.type("half a message");
  await test.step("it waits, and nothing of it is there", async () => {
    bring();
    await expect(waits).toHaveText("Install “Plan”?");
    await expect(t3.entry("inbox")).toBeVisible();
    await expect(t3.entry("plan")).toHaveCount(0);
  });
  await test.step("the question says what it may do, and can wait", async () => {
    await waits.click();
    await expect(question).toContainText("runs a program on this computer with all your rights");
    await expect(question).toContainText("https://example.org/plan#1");
    await question.getByRole("button", { name: "Later" }).click();
    await expect(question).toHaveCount(0);
    expect(fs.readdirSync(home.installed)).toEqual([]);
  });
  await test.step("a press installs it", async () => {
    await waits.click();
    await question.getByRole("button", { name: "Install", exact: true }).click();
    await expect(t3.entry("plan")).toBeVisible();
    await expect(waits).toHaveCount(0);
  });
  await test.step("an update names what is new, and a no leaves the old one", async () => {
    const file = path.join(from, "plugin.json");
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), version: "2.0.0", uses: ["threads"] }));
    bring();
    await expect(waits).toHaveText("Update “Plan”?");
    await waits.click();
    await expect(question.getByRole("listitem").filter({ hasText: "(new)" })).toHaveCount(1);
    await question.getByRole("button", { name: "Don't install" }).click();
    await expect(waits).toHaveCount(0);
    expect((await desk.plugin("plan"))?.version).toBe("1.0.0");
    expect(readAsks(home)).toEqual({});
  });
  await expect(t3.writingBox()).toContainText("half a message");
  expect(await t3.stillHere()).toBe(true);
});

test("files that change after the question are not installed", async ({ t3, desk, page }) => {
  const home = new Home(desk.home), question = page.locator("[data-plugin-question=plan]");
  await expect(t3.entry("inbox")).toBeVisible();
  ask(home, "plan", path.join(SAMPLES, "plan"), "https://example.org/plan#1");
  await page.locator("[data-plugin-ask=plan]").click();
  fs.appendFileSync(path.join(home.incoming, "plan/server.js"), "\n// swapped");
  await question.getByRole("button", { name: "Install", exact: true }).click();
  await expect(question.getByRole("alert")).toContainText("Its files may have changed");
  expect(fs.readdirSync(home.installed)).toEqual([]);
});
