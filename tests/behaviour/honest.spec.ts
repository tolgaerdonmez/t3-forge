/** No page is closed that got the keys by a press, however late the word of it comes. What takes them without one: keys.spec.ts and steal.spec.ts. */
import type { Page } from "@playwright/test";
import { type Desk, expect, test } from "../support/desk.ts";

// As a page of cards does it: each press draws anew and moves the cursor on, and what the hub says draws, too.
const CARDS = `<!doctype html><script src="@page.js"></script><body style="margin:0"><main tabindex="-1"></main><script type="module">
  const main = document.querySelector("main");
  let at = 0, words = "";
  function draw() {
    const before = document.querySelector("#words"), cursor = before && before === document.activeElement ? before.selectionStart : null;
    const field = Object.assign(document.createElement("input"), { id: "words", value: words, oninput: () => { words = field.value; } });
    const next = Object.assign(document.createElement("button"), { textContent: "Next", onclick: () => { at++; draw(); document.querySelector("#words").focus(); } });
    main.replaceChildren(field, next, Object.assign(document.createElement("b"), { textContent: "card " + at }));
    if (cursor !== null) { field.focus(); field.setSelectionRange(cursor, cursor); }
  }
  draw(); t3.onContext(draw); t3.on("tick", draw);
</script>`;
const cards = (desk: Desk) => {
  desk.write("cards", "index.html", CARDS);
  desk.write("cards", "server.js", 'export default ({ status, send }) => { status({ line: "Cards wait", action: "Unfold" }); let n = 0; setInterval(() => send("tick", n++), 2000); return {}; };');
  desk.write("cards", "mod.json", JSON.stringify({ api: 1, title: "Cards", icon: "x", version: "0", places: { top: "index.html", line: "index.html", modal: "index.html" }, server: "server.js" }));
};
/** The guard alone calls the main window's focus(): each call is a time it took the keys from a page. Call it before anything is pressed. */
const watch = (page: Page) => page.evaluate(() => { const own = window.focus.bind(window); (window as any).takenBack = 0; window.focus = () => { (window as any).takenBack++; own(); }; });
const none = async (page: Page, when: string) => {
  await expect(page.locator("[data-mod-shut]"), `closed: ${when}`).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).takenBack), `taken back: ${when}`).toBe(0);
};
/** T3 Code's page stands still again and again, as on a computer with too much to do. */
const stutter = (page: Page) => page.evaluate(() => { const stall = () => { const end = performance.now() + 220; while (performance.now() < end); setTimeout(stall, 30); }; stall(); });

test("window, line and page answer to presses while T3 Code stutters", async ({ t3, desk, page }) => {
  test.setTimeout(90_000);
  cards(desk);
  await expect(t3.frame("top", "cards").locator("#words")).toBeVisible();
  await watch(page);
  await stutter(page);
  for (const [place, open] of [["top", null], ["unfolded", () => page.locator("[data-composer-banner-stack]").getByRole("button", { name: "Unfold" }).click()], ["modal", () => t3.entry("cards").click()]] as const) {
    await t3.writingBox().click();
    await page.keyboard.type("mine ");
    await open?.();
    const here = t3.frame(place, "cards");
    await expect(here.locator("#words")).toBeVisible();
    // In the first moment after a frame is there, the browser still gives a click in it to the page around it.
    await page.waitForTimeout(1000);
    await here.getByRole("button", { name: "Next" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(place, { delay: 60 });
    await expect(here.locator("#words")).toHaveValue(new RegExp(`${place}$`));
    await none(page, place);
    if (place === "modal") { await page.keyboard.press("Escape"); await expect(page.locator("[data-mod-modal=cards]")).toHaveCount(0); }
  }
  await t3.writingBox().click();
  await page.keyboard.type("again", { delay: 60 });
  await expect(t3.writingBox()).toContainText(/again/);
  await none(page, "back in the writing box");
});

test("a page that is busy itself hears of the press late, and stays", async ({ t3, desk, page }) => {
  test.setTimeout(45_000);
  desk.write("works", "index.html", '<!doctype html><script src="@page.js"></script><body style="margin:0"><input id="box" style="width:200px;height:30px"><script>setInterval(() => { const end = performance.now() + 2500; while (performance.now() < end); }, 2600);</script>');
  desk.write("works", "mod.json", JSON.stringify({ api: 1, title: "Works", icon: "x", version: "0", places: { top: "index.html" } }));
  const place = page.locator("[data-mod-top=works] iframe");
  await expect(place).toBeVisible();
  await page.waitForTimeout(3000);
  await watch(page);
  const { x, y } = (await place.boundingBox())!;
  for (let n = 0; n < 3; n++) {
    await t3.writingBox().click();
    await page.waitForTimeout(300);
    void page.mouse.click(x + 60, y + 15).catch(() => {});
    await page.waitForTimeout(3500);
    await none(page, `press ${n + 1}`);
  }
});

test("the hub starts again while the reader writes, and nobody is closed", async ({ t3, desk, front, page }) => {
  test.setTimeout(60_000);
  cards(desk);
  const here = t3.frame("top", "cards");
  await expect(here.locator("#words")).toBeVisible();
  // In the first moment after a frame is there, the browser still gives a click in it to the page around it.
  await page.waitForTimeout(1000);
  await watch(page);
  await here.locator("#words").click();
  await page.keyboard.type("a note");
  await t3.writingBox().click();
  await page.waitForTimeout(3500);
  await desk.stopHub();
  await page.keyboard.type("one two ", { delay: 80 });
  await desk.startHub(front.origins);
  front.connect({ hub: desk.hubUrl, key: desk.key, proof: desk.proof });
  await page.keyboard.type("three four five six seven eight nine ten", { delay: 120 });
  await page.waitForTimeout(3000);
  await none(page, "after the restart");
  await expect(t3.writingBox()).toContainText("one two three four five six seven eight nine ten");
});
