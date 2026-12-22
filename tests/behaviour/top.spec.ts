/** The top of the sidebar, above the threads. */
import { expect, test } from "../support/desk.ts";

const plugin = (more: object = {}) => JSON.stringify({ api: 1, title: "Tiles", icon: "x", version: "0", places: { top: "top.html" }, ...more });
const tiles = (style = "") => `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="padding: 4px"><button style="${style}">A tile</button><script type="module">document.querySelector("button").onclick = () => t3.open("panel");</script>`;
test.use({ plugins: ["inbox"] });

test.beforeEach(async ({ t3, desk }) => {
  await expect(t3.entry("inbox")).toBeVisible();
  desk.write("tiles", "top.html", tiles());
  desk.write("tiles", "plugin.json", plugin());
});

test("it stands between search and threads, as high as its content, up to a limit", async ({ t3, desk, page }) => {
  const place = page.locator("[data-plugin-top=tiles]"), tile = t3.frame("top", "tiles").getByRole("button", { name: "A tile" });
  await expect(tile).toBeVisible();
  const box = async () => (await place.boundingBox())!, search = (await page.getByRole("combobox", { name: "Search threads" }).boundingBox())!;
  await expect.poll(async () => (await box()).height).toBeLessThan(60);
  expect((await box()).y).toBeGreaterThanOrEqual(search.y + search.height);
  expect((await box()).y + (await box()).height).toBeLessThanOrEqual((await page.locator("[data-slot=scroll-area-viewport]", { has: page.locator("li[data-thread-item]") }).boundingBox())!.y);
  desk.write("tiles", "top.html", tiles("height: 150px"));
  await expect.poll(async () => (await box()).height).toBeGreaterThan(150);
  desk.write("tiles", "top.html", tiles("height: 2000px"));
  await expect.poll(async () => (await box()).height).toBe(240);
  desk.write("tiles", "top.html", tiles("display: none"));
  await expect.poll(async () => (await box()).height).toBeLessThan(20);
  // And from nothing it grows again.
  desk.write("tiles", "top.html", tiles());
  await expect.poll(async () => (await box()).height).toBeGreaterThan(30);
  expect(await t3.stillHere()).toBe(true);
});

test("it steps aside while T3 Code searches, also for the searches before, and doesn't start over", async ({ t3, page }) => {
  const place = page.locator("[data-plugin-top=tiles]"), search = page.getByRole("combobox", { name: "Search threads" }), tile = t3.frame("top", "tiles").getByRole("button");
  await expect(tile).toBeVisible();
  await tile.evaluate((button) => { button.textContent = "The same tile"; });
  await search.fill("notes");
  await expect(place).toBeHidden();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
  // The empty field has the focus now, and T3 Code offers what was searched before.
  await page.getByRole("button", { name: "Clear thread search" }).click();
  await expect(page.getByRole("listbox", { name: "Recent searches" })).toBeVisible();
  await expect(place).toBeHidden();
  await t3.writingBox().click();
  await expect(place).toBeVisible();
  await expect(tile).toHaveText("The same tile");
});

test("it has the sidebar's color, also after a change of the theme", async ({ t3, page }) => {
  const color = (name: string) => page.evaluate((name) => { const probe = document.body.appendChild(document.createElement("i")); probe.style.background = `var(${name})`; const { backgroundColor } = getComputedStyle(probe); probe.remove(); return backgroundColor; }, name);
  const own = () => t3.frame("top", "tiles").locator("html").evaluate((html) => getComputedStyle(html).backgroundColor);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(async () => (await own()) === (await color("--sidebar"))).toBe(true);
  const light = await own();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(own).not.toBe(light);
  await expect.poll(async () => (await own()) === (await color("--sidebar"))).toBe(true);
});

test("several stand one under the other, and one alone has no entry below", async ({ t3, desk, page }) => {
  desk.write("more", "top.html", tiles());
  desk.write("more", "plugin.json", plugin({ title: "More" }));
  await expect(page.locator("[data-plugin-top]")).toHaveCount(2);
  await expect(t3.entry("tiles")).toHaveCount(0);
  desk.write("tiles", "panel.html", tiles());
  desk.write("tiles", "plugin.json", plugin({ places: { top: "top.html", panel: "panel.html" } }));
  await expect(t3.entry("tiles")).toBeVisible();
  await t3.frame("top", "tiles").getByRole("button").click();
  await expect(page.locator("[data-plugin-panel=tiles]")).toBeVisible();
});
