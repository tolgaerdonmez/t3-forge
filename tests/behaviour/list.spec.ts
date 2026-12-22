/** The families sample orders, filters, nests and redraws the threads in the sidebar. */
import { expect, test, type T3Page } from "../support/desk.ts";

test.use({ plugins: ["families"], thread: "login" });
const drawn = (t3: T3Page) => t3.page.locator("li[data-plugin-row]");
test.beforeEach(async ({ t3 }) => { await expect(drawn(t3)).toHaveCount(7); });
const only = (order: string[], names: string[]) => order.filter((name) => names.includes(name));
const OTHERS = ["card", "notes", "libraries", "login"];

test("members stand indented under their lead, everything else is T3 Code's", async ({ t3 }) => {
  const order = await t3.order();
  expect(order.slice(order.indexOf("alpha"), order.indexOf("alpha") + 4)).toEqual(["alpha", "alpha1", "alpha2", "alpha3"]);
  expect(order.slice(order.indexOf("beta"), order.indexOf("beta") + 3)).toEqual(["beta", "beta1", "beta2"]);
  expect((await t3.row("alpha1").boundingBox())!.x).toBeGreaterThan((await t3.row("alpha").boundingBox())!.x);
  for (const name of OTHERS) await expect(t3.row(name as "card")).not.toHaveAttribute("data-plugin-row");
  await expect(t3.row("alpha")).toContainText("1 waiting for you");
  // Its styles come from a file of their own.
  await expect(t3.row("alpha").locator(".lead")).toHaveCSS("display", "flex");
});

test("a redrawn row opens, has T3 Code's menu, takes the keyboard and renames", async ({ t3, page }) => {
  const row = (name: "alpha1" | "alpha3") => t3.row(name).locator("[data-sidebar-row]");
  await t3.rowsRest();
  await row("alpha1").click();
  await expect.poll(() => t3.isOpen("alpha1")).toBe(true);
  await expect(row("alpha1")).toHaveAttribute("aria-current", "page");
  await row("alpha3").click({ button: "right" });
  await expect(page.getByRole("menu").first()).toContainText(/rename/i);
  await page.keyboard.press("Escape");
  await row("alpha1").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => t3.isOpen("alpha2")).toBe(true);
  await row("alpha1").dblclick();
  await expect(t3.row("alpha1").locator("input")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(t3.row("alpha1")).toHaveAttribute("data-plugin-row");
});

test("folding hides members but never one that waits for you, also after a reload", async ({ t3, page }) => {
  await t3.rowsRest();
  await t3.row("alpha").getByRole("button", { name: "Threads of Alpha" }).click();
  await expect.poll(() => t3.order()).not.toContain("alpha1");
  expect(only(await t3.order(), ["alpha", "alpha1", "alpha2", "alpha3"])).toEqual(["alpha", "alpha2"]);
  await page.reload();
  await expect(drawn(t3)).toHaveCount(5);
  expect(await t3.isOpen("login")).toBe(true);
});

test("its menus filter and sort", async ({ t3, page }) => {
  await page.getByLabel("Show", { exact: true }).selectOption("families");
  await expect.poll(async () => only(await t3.order(), OTHERS)).toEqual([]);
  await page.getByLabel("Show", { exact: true }).selectOption("mine");
  await expect.poll(() => t3.order()).toEqual(["alpha", "alpha2", "beta", "beta2"]);
  await page.getByLabel("Show", { exact: true }).selectOption("all");
  await page.getByLabel("Sort", { exact: true }).selectOption("name");
  await expect.poll(async () => only(await t3.order(), OTHERS)).toEqual(["libraries", "login", "notes", "card"]);
});

test("dragging is off while a plugin orders the list", async ({ t3, page }) => {
  const before = await t3.order(), from = (await t3.row("login").boundingBox())!;
  await page.mouse.move(from.x + 60, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y - 150, { steps: 8 });
  await page.mouse.up();
  expect(await t3.order()).toEqual(before);
});

test("a plugin can add a color and a line to T3 Code's own row", async ({ t3, desk }) => {
  desk.edit("families", "threads.js", (code) => code.replace("return answer;", 'for (const item of answer) if (byKey(item.id)) Object.assign(item, { color: "#e0762f", after: "<small>due on Monday</small>" });\n    return answer;').replace("list(threads, view) {", 'list(threads, view) {\n    const byKey = (id) => threads.find((one) => one.id === id)?.title === "Notes for Monday";'));
  await expect(t3.page.getByText("due on Monday")).toBeVisible();
  await expect(t3.row("notes")).not.toHaveAttribute("data-plugin-row");
  await expect(t3.row("notes")).toHaveCSS("box-shadow", /224, 118, 47/);
});

test("an edit shows, a mistake gives T3 Code's list back with a note, the repair undoes it", async ({ t3, desk, page }) => {
  const own = await t3.order(), undo = desk.edit("families", "threads.js", (code) => code.replace("threads`}</small>", "people`}</small>"));
  await expect(t3.row("beta")).toBeVisible();
  undo();
  const repair = desk.edit("families", "threads.js", (code) => code.replace("list(threads, view) {", 'list(threads, view) {\n    throw new Error("boom");'));
  await expect(page.locator("[data-plugin-list-error]")).toHaveAttribute("title", /boom/);
  await expect(drawn(t3)).toHaveCount(0);
  expect((await t3.order()).toSorted()).toEqual(own.toSorted());
  repair();
  await expect(drawn(t3)).toHaveCount(7);
  await expect(page.locator("[data-plugin-list-error]")).toHaveCount(0);
});

test("a plugin that hangs doesn't freeze T3 Code, which takes its list back", async ({ t3, desk, page }) => {
  desk.edit("families", "threads.js", (code) => code.replace("list(threads, view) {", "list(threads, view) {\n    for (;;) {}"));
  await expect(page.locator("[data-plugin-list-error]")).toHaveAttribute("title", /no answer/);
  await expect(drawn(t3)).toHaveCount(0);
  await t3.row("notes").locator("[data-sidebar-row]").click();
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
});

test("removing the plugin gives T3 Code's list back", async ({ t3, desk, page }) => {
  (await import("node:fs")).rmSync(`${desk.own}/families`, { recursive: true });
  await expect(drawn(t3)).toHaveCount(0);
  await expect(page.locator("[data-plugin-controls]")).toHaveCount(0);
  expect(await t3.order()).toHaveLength(11);
});
