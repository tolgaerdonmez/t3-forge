/** Two plugins can't draw one list. Whoever draws keeps it, and the reader gives it to another in T3 Code's filter button. */
import fs from "node:fs";
import path from "node:path";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Desk, expect, test, T3Page, world } from "../support/desk.ts";

test.use({ plugins: ["families"], thread: "login" });
const drawn = (t3: T3Page) => t3.page.locator("li[data-plugin-row]"), theirs = (t3: T3Page) => t3.page.getByText("by another", { exact: true }), drawers = (t3: T3Page) => t3.page.locator("[data-plugin-drawers]");
/** By name it comes before the one that draws. */
const FILES = {
  "plugin.json": JSON.stringify({ api: 1, title: "Another", icon: "list", version: "1", places: { list: "list.js" } }),
  "list.js": 'export default { controls: [{ id: "size", label: "Size", options: { small: "Small", big: "Big" } }], list: (threads) => threads.slice(0, 2).map(({ id }) => ({ id, after: "<small>by another</small>" })) };',
};
const bring = (desk: Desk) => { for (const [file, text] of Object.entries(FILES).reverse()) desk.write("another", file, text); return expect.poll(async () => (await desk.plugin("another"))?.places.list).toBe("list.js"); };
async function choose(t3: T3Page, place: string, name: string) {
  await t3.filter().click();
  const line = drawers(t3).getByRole("button", { name: new RegExp(`^${place}: `) });
  await line.click();
  await drawers(t3).getByRole("radiogroup", { name: place, exact: true }).getByText(name, { exact: true }).click();
  await expect(line).toHaveAccessibleName(`${place}: ${name}`);
  await t3.page.keyboard.press("Escape");
  await expect(drawers(t3)).toHaveCount(0);
}
test.beforeEach(async ({ t3 }) => { await expect(drawn(t3)).toHaveCount(7); });

test.describe("in two windows", () => {
  test.use({ surface: "browser" });
  test("a new list plugin stands back until it is chosen, and T3 Code's own list can be chosen", async ({ t3, desk, context }) => {
    const second = new T3Page(await context.newPage(), t3.url), both = [t3, second];
    await second.open("card");
    await expect(drawn(second)).toHaveCount(7);
    await test.step("alone there is nothing to choose, and what the reader chose in its menus is its own", async () => {
      await t3.openMenus();
      await expect(drawers(t3)).toHaveCount(0);
      await t3.page.keyboard.press("Escape");
      await expect(t3.menus()).toHaveCount(0);
      await t3.choose("Sort", "By name");
    });
    await bring(desk);
    await test.step("it comes and takes nothing", async () => {
      await t3.filter().click();
      await expect(drawers(t3).getByRole("button")).toHaveAccessibleName("List drawn by: Families");
      await t3.page.keyboard.press("Escape");
      await expect(t3.menus()).toHaveCount(0);
      for (const window of both) { await expect(drawn(window)).toHaveCount(7); await expect(theirs(window)).toHaveCount(0); }
    });
    await test.step("chosen in one window it draws in both", async () => {
      await choose(t3, "List drawn by", "Another");
      for (const window of both) { await expect(theirs(window)).toHaveCount(2); await expect(drawn(window)).toHaveCount(0); }
      await t3.openMenus();
      await expect(t3.menu("Size")).toBeVisible();
      await expect(t3.menu("Sort")).toHaveCount(0);
      await t3.page.keyboard.press("Escape");
      await expect(t3.menus()).toHaveCount(0);
    });
    await test.step("T3 Code's own list, with both still there", async () => {
      await choose(second, "List drawn by", "T3 Code");
      for (const window of both) { await expect(theirs(window)).toHaveCount(0); await expect(drawn(window)).toHaveCount(0); }
    });
    await test.step("the first one again, as the reader left it", async () => {
      await choose(t3, "List drawn by", "Families");
      for (const window of both) await expect(drawn(window)).toHaveCount(7);
      await t3.openMenus();
      await expect(t3.menu("Sort")).toHaveAccessibleName("Sort: By name");
    });
  });
});

test("when the chosen one breaks T3 Code draws the list, not the other one", async ({ t3, desk }) => {
  await bring(desk);
  const repair = desk.edit("families", "plugin.json", (text) => text.slice(1));
  await expect(drawn(t3)).toHaveCount(0);
  await t3.filter().click();
  await expect(drawers(t3).getByRole("button")).toHaveAccessibleName("List drawn by: T3 Code");
  await expect(theirs(t3)).toHaveCount(0);
  await t3.page.keyboard.press("Escape");
  repair();
  await expect(drawn(t3)).toHaveCount(7);
});

test("the question before installing says who draws the list now, and the yes doesn't change that", async ({ t3, desk, page }) => {
  const from = path.join(desk.home, "elsewhere"), question = page.locator("[data-plugin-question=another]");
  fs.mkdirSync(from);
  for (const [file, text] of Object.entries(FILES)) fs.writeFileSync(path.join(from, file), text);
  ask(new Home(desk.home), "another", from, "https://example.org/another#1");
  await page.locator("[data-plugin-ask=another]").click();
  await expect(question.locator("[data-plugin-stands-back=list]")).toHaveText("“Families” draws the thread list now, and keeps it. You can choose this one in the filter button above your threads, under “List drawn by”.");
  await question.getByRole("button", { name: "Install", exact: true }).click();
  await expect.poll(async () => (await desk.plugin("another"))?.places.list).toBe("list.js");
  await expect(drawn(t3)).toHaveCount(7);
  await choose(t3, "List drawn by", "Another");
  await expect(theirs(t3)).toHaveCount(2);
});

test.describe("beside answers", () => {
  test.use({ thread: "libraries" });
  test("it is the same, and that place can stay empty", async ({ t3, desk, page }) => {
    const drawing = page.locator("[data-plugin-drawing]"), beside = (id: string) => { desk.write(id, "beside.js", `export default { beside: ({ threadId }) => (threadId === ${JSON.stringify(world().threads.libraries)} ? "<b>${id}</b>" : null) };`); desk.write(id, "plugin.json", JSON.stringify({ api: 1, title: id, icon: "x", version: "1", places: { beside: "beside.js" } })); };
    beside("second");
    await expect(drawing).toHaveText("second");
    beside("first");
    await expect.poll(async () => (await desk.plugin("first"))?.places.beside).toBe("beside.js");
    await expect(drawing).toHaveText("second");
    await choose(t3, "Beside answers", "first");
    await expect(drawing).toHaveText("first");
    await choose(t3, "Beside answers", "Nothing");
    await expect(drawing).toHaveCount(0);
  });
});
