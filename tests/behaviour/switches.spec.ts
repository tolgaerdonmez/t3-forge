/** Plugins are on or off. Two that can't work together are never both on, and only the reader decides between them. */
import fs from "node:fs";
import path from "node:path";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Desk, expect, test, T3Page, world } from "../support/desk.ts";

test.use({ plugins: ["families"], thread: "login" });
const drawn = (t3: T3Page) => t3.page.locator("li[data-plugin-row]"), theirs = (t3: T3Page) => t3.page.getByText("by another", { exact: true });
const all = (t3: T3Page) => t3.page.locator("[data-plugins-page]"), asks = (t3: T3Page) => t3.page.locator('[data-plugin-undecided="own/another"]'), question = (t3: T3Page, id = "another") => t3.page.locator(`[data-plugin-instead="own/${id}"]`);
const openAll = async (t3: T3Page) => { await t3.page.locator("[data-plugins-entry]").click(); await expect(all(t3)).toBeVisible(); };
const flip = (t3: T3Page, title: string) => all(t3).getByRole("switch", { name: title, exact: true });
/** By name it comes before the one that has the list. */
const FILES = {
  "plugin.json": JSON.stringify({ api: 1, title: "Another", icon: "list", version: "1", places: { list: "list.js" } }),
  "list.js": 'export default { list: (threads) => threads.slice(0, 2).map(({ id }) => ({ id, after: "<small>by another</small>" })) };',
};
const bring = (desk: Desk) => { for (const [file, text] of Object.entries(FILES).reverse()) desk.write("another", file, text); };

test.describe("in two windows", () => {
  test.use({ surface: "browser" });
  test("a second one for the list comes switched off and asks; the page of all switches them", async ({ t3, desk, context }) => {
    test.slow();
    await expect(drawn(t3)).toHaveCount(7);
    const second = new T3Page(await context.newPage(), t3.url), both = [t3, second];
    await second.open("card");
    await t3.choose("Sort", "By name");
    bring(desk);
    await test.step("it asks in both, and the list stays", async () => {
      for (const window of both) { await expect(asks(window)).toHaveText("Use “Another”?"); await expect(drawn(window)).toHaveCount(7); await expect(theirs(window)).toHaveCount(0); }
    });
    await test.step("the question says what goes, and can be left at that", async () => {
      await asks(t3).click();
      await expect(question(t3)).toContainText("Use “Another” instead of “Families”?");
      await expect(question(t3)).toContainText("“Families” draws the thread list already, and only one can. “Families” goes off, and its list with it. Nothing is deleted.");
      await question(t3).getByRole("button", { name: "Leave it off" }).click();
      for (const window of both) await expect(asks(window)).toHaveCount(0);
      await expect(drawn(t3)).toHaveCount(7);
    });
    await test.step("switched on, it asks before the other one goes", async () => {
      await openAll(t3);
      await expect(flip(t3, "Families")).toBeChecked();
      await expect(flip(t3, "Another")).not.toBeChecked();
      await flip(t3, "Another").click();
      await question(t3).getByRole("button", { name: "Cancel" }).click();
      await expect(flip(t3, "Another")).not.toBeChecked();
      await flip(t3, "Another").click();
      await question(t3).getByRole("button", { name: "Use “Another”" }).click();
      await expect(flip(t3, "Another")).toBeChecked();
      await expect(flip(t3, "Families")).not.toBeChecked();
      for (const window of both) { await expect(theirs(window)).toHaveCount(2); await expect(drawn(window)).toHaveCount(0); }
    });
    await test.step("switched off, T3 Code's own list is there, and nothing else takes it", async () => {
      await flip(t3, "Another").click();
      for (const window of both) { await expect(theirs(window)).toHaveCount(0); await expect(drawn(window)).toHaveCount(0); }
      await expect(flip(t3, "Families")).not.toBeChecked();
    });
    await test.step("the first one again, as the reader left it", async () => {
      await flip(t3, "Families").click();
      for (const window of both) await expect(drawn(window)).toHaveCount(7);
      await t3.openMenus();
      await expect(t3.menu("Sort")).toHaveAccessibleName("Sort: By name");
    });
  });
});

test("when the one that has the list breaks, T3 Code draws it, not the other one", async ({ t3, desk }) => {
  await expect(drawn(t3)).toHaveCount(7);
  bring(desk);
  await expect(asks(t3)).toBeVisible();
  const repair = desk.edit("families", "plugin.json", (text) => text.slice(1));
  await expect(drawn(t3)).toHaveCount(0);
  await openAll(t3);
  await expect(flip(t3, "families")).toBeChecked();
  await expect(all(t3).locator('[data-plugin-switch="own/families"]')).toContainText("plugin.json:");
  await expect(theirs(t3)).toHaveCount(0);
  repair();
  await expect(drawn(t3)).toHaveCount(7);
});

test("before installing one can choose it instead, or have it switched off", async ({ t3, desk, page }) => {
  const from = path.join(desk.home, "elsewhere"), home = new Home(desk.home), asked = page.locator("[data-plugin-question=another]"), come = async () => { ask(home, "another", from, "https://example.org/another#1"); await page.locator("[data-plugin-ask=another]").click(); };
  fs.mkdirSync(from);
  for (const [file, text] of Object.entries(FILES)) fs.writeFileSync(path.join(from, file), text);
  await come();
  await expect(asked).toContainText("“Families” draws the thread list already, and only one can.");
  await asked.getByRole("button", { name: "Install", exact: true }).click();
  await openAll(t3);
  await expect(flip(t3, "Another")).not.toBeChecked();
  await expect(asks(t3)).toHaveCount(0);
  await expect(page.locator('[data-plugin-undecided="installed/another"]')).toHaveCount(0);
  await expect(drawn(t3)).toHaveCount(7);
  await come();
  await asked.getByRole("checkbox", { name: "Use it instead of “Families”" }).click();
  await expect(asked).toContainText("“Families” goes off, and its list with it. Nothing is deleted.");
  await asked.getByRole("button", { name: "Install", exact: true }).click();
  await expect(theirs(t3)).toHaveCount(2);
  await expect(flip(t3, "Families")).not.toBeChecked();
});

test.describe("beside answers", () => {
  test.use({ thread: "libraries" });
  test("one that only draws there comes in beside the one with the list, and the reader says who draws", async ({ t3, desk, page }) => {
    const drawing = page.locator("[data-plugin-drawing]"), code = (word: string) => `beside: ({ threadId }) => (threadId === ${JSON.stringify(world().threads.libraries)} ? "<b>${word}</b>" : null)`;
    desk.edit("families", "threads.js", (text) => text.replace("export default {", `export default { ${code("theirs")},`));
    desk.edit("families", "plugin.json", (text) => JSON.stringify({ ...JSON.parse(text), places: { ...JSON.parse(text).places, beside: "threads.js" } }));
    await expect(drawing).toHaveText("theirs");
    desk.write("faces", "beside.js", `export default { ${code("faces")} };`);
    desk.write("faces", "plugin.json", JSON.stringify({ api: 1, title: "Faces", icon: "x", version: "1", places: { beside: "beside.js" } }));
    await openAll(t3);
    const row = all(t3).locator('[data-plugin-switch="own/faces"]');
    await expect(flip(t3, "Faces")).toBeChecked();
    await expect(flip(t3, "Families")).toBeChecked();
    await expect(row).toContainText("“Families” draws beside answers.");
    await expect(drawn(t3)).toHaveCount(7);
    await row.getByRole("button", { name: "Use this one" }).click();
    await expect(all(t3).locator('[data-plugin-switch="own/families"]')).toContainText("“Faces” draws beside answers.");
    await expect(drawn(t3)).toHaveCount(7);
    await page.locator("[data-plugins-entry]").click();
    await expect(drawing).toHaveText("faces");
  });
});

test.describe("one that is off", () => {
  test.use({ plugins: ["inbox"], thread: "card" });
  test("leaves its places at once, and has them again", async ({ t3, page }) => {
    await t3.entry("inbox").click();
    await expect(t3.frame("panel", "inbox").locator("body")).not.toBeEmpty();
    await expect(page.locator("[data-plugin-card=inbox]")).toBeVisible();
    await openAll(t3);
    await flip(t3, "Inbox").click();
    await expect(t3.entry("inbox")).toHaveCount(0);
    await page.locator("[data-plugins-entry]").click();
    await expect(page.locator("[data-plugin-panel=inbox]")).toHaveCount(0);
    await expect(page.locator("[data-plugin-card-off]").first()).toHaveText("“Inbox” is off.");
    expect(await t3.stillHere()).toBe(true);
    // Only the entry of all of them is left, and leads back.
    await openAll(t3);
    await flip(t3, "Inbox").click();
    await page.locator("[data-plugins-entry]").click();
    await expect(page.locator("[data-plugin-card=inbox]")).toBeVisible();
    await expect(t3.frame("panel", "inbox").locator("body")).not.toBeEmpty();
  });
});
