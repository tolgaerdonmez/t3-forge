/** The top of the sidebar, above the threads. */
import { expect, test } from "../support/desk.ts";

const mod = (more: object = {}) => JSON.stringify({ api: 1, title: "Tiles", icon: "x", version: "0", places: { top: "top.html" }, ...more });
const tiles = (style = "") => `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="padding: 4px"><button style="${style}">A tile</button><script type="module">document.querySelector("button").onclick = () => t3.open("panel");</script>`;
test.use({ mods: ["inbox"] });

test.beforeEach(async ({ t3, desk }) => {
  await expect(t3.entry("inbox")).toBeVisible();
  desk.write("tiles", "top.html", tiles());
  desk.write("tiles", "mod.json", mod());
});

test("it stands between search and threads, as high as its content, up to a limit", async ({ t3, desk, page }) => {
  const place = page.locator("[data-mod-top=tiles]"), tile = t3.frame("top", "tiles").getByRole("button", { name: "A tile" });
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
  const place = page.locator("[data-mod-top=tiles]"), search = page.getByRole("combobox", { name: "Search threads" }), tile = t3.frame("top", "tiles").getByRole("button");
  await expect(tile).toBeVisible();
  await tile.evaluate((button) => { button.textContent = "The same tile"; });
  await search.fill("Notes for Monday");
  await expect(place).toBeHidden();
  await expect(page.getByRole("listbox", { name: "Thread search results" }).getByRole("option")).toHaveCount(1);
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
  // What is painted counts: the corner of the place, and the sidebar right beside it. The sidebar has a fine grain.
  const own = () => paint(0.5), sidebar = () => paint(-4);
  const paint = async (dx: number) => {
    const { x, y } = (await page.locator("[data-mod-top=tiles]").boundingBox())!, picture = await page.screenshot({ clip: { x: x + Math.floor(dx), y: y + 2, width: 3, height: 20 } });
    return page.evaluate(async (bytes) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (char) => char.charCodeAt(0))])), canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      canvas.drawImage(image, 0, 0);
      const { data } = canvas.getImageData(0, 0, image.width, image.height);
      return Math.round(data.filter((_, index) => index % 4 === 1).reduce((sum, value) => sum + value, 0) / (data.length / 4));
    }, picture.toString("base64"));
  };
  const alike = async () => Math.abs((await own()) - (await sidebar())) <= 4;
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(alike).toBe(true);
  const light = await own();
  expect(light).toBeGreaterThan(200);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(own).toBeLessThan(60);
  await expect.poll(alike).toBe(true);
});

test("several stand one under the other, and one alone has no entry below", async ({ t3, desk, page }) => {
  desk.write("more", "top.html", tiles());
  desk.write("more", "mod.json", mod({ title: "More" }));
  await expect(page.locator("[data-mod-top]")).toHaveCount(2);
  await expect(t3.entry("tiles")).toHaveCount(0);
  desk.write("tiles", "panel.html", tiles());
  desk.write("tiles", "mod.json", mod({ places: { top: "top.html", panel: "panel.html" } }));
  await expect(t3.entry("tiles")).toBeVisible();
  // After an edit the mod loads again, and a press meanwhile meets a page that is going.
  await expect(async () => {
    await t3.frame("top", "tiles").getByRole("button").click({ timeout: 1500 });
    await expect(page.locator("[data-mod-panel=tiles]")).toBeVisible();
  }).toPass({ timeout: 15_000 });
});

test("after a press in it the panel it opens may take the keys, and T3 Code's own field keeps them otherwise", async ({ t3, desk, page }) => {
  // As mods do it: the page learns from the server part what was pressed. While it loads it isn't in the panel yet, and can't take the keys.
  desk.write("tiles", "server.js", `export default ({ send }) => ({ pick() { send("picked", Date.now()); } });`);
  desk.write("tiles", "top.html", tiles().replace("() => t3.open", `async () => { await t3.call("pick"); await t3.open`).replace(`("panel");`, `("panel"); };`));
  desk.write("tiles", "panel.html", `<!doctype html><script src="@page.js"></script><textarea></textarea><script type="module">t3.on("picked", () => document.querySelector("textarea").focus());</script>`);
  desk.write("tiles", "mod.json", mod({ places: { top: "top.html", panel: "panel.html" }, server: "server.js" }));
  await expect(t3.entry("tiles")).toBeVisible();
  const field = t3.frame("panel", "tiles").getByRole("textbox"), own = t3.writingBox();
  await own.click();
  await page.keyboard.type("mine");
  // After an edit the mod loads again, and a press meanwhile meets a page that is going.
  await expect(async () => {
    await t3.frame("top", "tiles").getByRole("button").click({ timeout: 1500 });
    await expect(page.locator("[data-mod-panel=tiles]")).toBeVisible();
    // The panel hears of the press through its server part, which may arrive a moment after it is shown.
    await expect(field).toBeFocused({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.keyboard.type("for the panel");
  await expect(field).toHaveValue("for the panel");
  await own.click();
  await page.keyboard.type(" again");
  await expect(own).toContainText("mine again");
  await expect(field).toHaveValue("for the panel");
});
