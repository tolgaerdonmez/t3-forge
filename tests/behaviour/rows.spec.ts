/** What a mod's rows keep of T3 Code's own, and what a mod may add to them: entries in the menu, and an order of the reader's. */
import type { Page } from "@playwright/test";
import { expect, test, type T3Page, world } from "../support/desk.ts";

test.use({ mods: ["families"], thread: "login" });
// All checks share T3 Code's server; one that settles a thread would hide it from the next one's order.
test.describe.configure({ mode: "serial" });
/** The families can be moved, and say what they heard. */
const MOVABLE = (code: string) => code
  .replace("html: lead(name, head, members, COLORS[index % COLORS.length], closed) });", 'html: lead(name, head, members, COLORS[index % COLORS.length], closed), movable: true, menu: [{ id: "look", label: "Look…", opens: "settings" }, { id: "shout", label: "Shout" }] });')
  .replace("Object.entries(families).entries()", 'Object.entries(families).toSorted(([a], [b]) => (view.sort === "mine" ? mine.indexOf(a) - mine.indexOf(b) : 0)).entries()')
  .replace("families = {};", 'families = {}, mine = [], loud = "";').replace("${esc(name)} · ", "${esc(name)}${loud} · ")
  .replace('t3: "T3\'s order",', 't3: "T3\'s order", mine: "My order",')
  .replace("  list(threads, view) {", `  onMove({ id, before, after }) {
    const nameOf = (one) => Object.keys(families).find((name) => one?.endsWith(families[name].lead)), rest = Object.keys(families).filter((name) => name !== nameOf(id)).toSorted((a, b) => mine.indexOf(a) - mine.indexOf(b));
    rest.splice(before ? rest.indexOf(nameOf(before)) : rest.indexOf(nameOf(after)) + 1, 0, nameOf(id));
    mine = rest;
    return { sort: "mine" };
  },
  onMenu(entry) { if (entry === "shout") loud = "!"; },
  list(threads, view) {`);
const drawn = (t3: T3Page) => t3.page.locator("li[data-mod-row]");
const surface = (t3: T3Page, name: Parameters<T3Page["row"]>[0]) => t3.row(name).locator("[data-sidebar-row]");
/** The list may be scrolled to the open thread, and then the first row lies under the search. */
const show = async (t3: T3Page, name: Parameters<T3Page["row"]>[0]) => { await surface(t3, name).evaluate((one) => one.scrollIntoView({ block: "center" })); return (await surface(t3, name).boundingBox())!; };
const card = (page: Page) => page.locator('[data-slot="tooltip-popup"]').filter({ has: page.locator("svg") });
const leads = async (t3: T3Page) => (await t3.order()).filter((name) => /^(alpha|beta)\d?$/.test(name));
const FIRST = ["alpha", "alpha1", "alpha2", "alpha3", "beta", "beta1", "beta2"], TURNED = ["beta", "beta1", "beta2", "alpha", "alpha1", "alpha2", "alpha3"];
test.beforeEach(async ({ t3 }) => { await expect(drawn(t3)).toHaveCount(7); await t3.rowsRest(); });
async function makeMovable(t3: T3Page, desk: import("../support/desk.ts").Desk) {
  desk.write("families", "settings.html", `<!doctype html><script src="@page.js"></script><p></p><script type="module">t3.onOpen((opened) => { document.querySelector("p").textContent = JSON.stringify(opened); });</script>`);
  desk.edit("families", "mod.json", (text) => text.replace('"list":', '"settings": "settings.html", "list":'));
  desk.edit("families", "threads.js", MOVABLE);
  await expect(surface(t3, "alpha")).toHaveAttribute("aria-keyshortcuts", /Alt/);
  await expect(drawn(t3)).toHaveCount(7);
  await t3.rowsRest();
}
/** Not let go yet. */
async function lift(t3: T3Page, name: "alpha" | "beta" | "beta1", goal: "alpha" | { x?: number; y: number }) {
  const from = await show(t3, name), to: { x?: number; y: number } = goal === "alpha" ? { y: (await surface(t3, goal).boundingBox())!.y + 22 } : goal, { mouse } = t3.page, x = from.x + 90, y = from.y + 12;
  await mouse.move(x, y);
  await mouse.down();
  await mouse.move(x, y + Math.sign(to.y - y) * 12, { steps: 3 });
  await mouse.move(to.x ?? x, to.y, { steps: 12 });
}

test.describe("T3 Code's hover card", () => {
  for (const name of ["alpha", "alpha1"] as const)
    test(`opens beside ${name}, as beside a row of T3 Code's own`, async ({ t3, page }) => {
      const look = async (row: "alpha" | "alpha1" | "login") => {
        await page.mouse.move(900, 300);
        await expect(card(page)).toHaveCount(0);
        const at = await show(t3, row);
        // One move onto a row doesn't always open T3 Code's tooltip on a busy Linux runner; move off and aim again.
        for (let aim = 0; aim < 4; aim++) {
          await page.mouse.move(900, 300);
          await page.mouse.move(at.x + 70 + (aim % 2), at.y + at.height / 2 + (aim % 3), { steps: 4 + aim * 2 });
          if (await card(page).waitFor({ state: "visible", timeout: 800 }).then(() => true, () => false)) break;
        }
        await expect(card(page)).toBeVisible({ timeout: 12_000 });
        // It may still glide over from the row before, and jitter under load; let it settle and read the box once.
        await page.waitForTimeout(600);
        const boxOf = () => card(page).boundingBox({ timeout: 1500 }).catch(() => null);
        let box = await boxOf(), beside = at;
        for (let retry = 0; box === null && retry < 2; retry++) {
          // The list may have moved the row while the card opened; put it back first.
          beside = await show(t3, row);
          await page.mouse.move(900, 300);
          await page.mouse.move(beside.x + 70 + (retry % 2), beside.y + beside.height / 2 + (retry % 3), { steps: 6 });
          await expect(card(page)).toBeVisible({ timeout: 12_000 });
          await page.waitForTimeout(600);
          box = await boxOf();
        }
        if (!box) throw new Error("the hover card has no box");
        return { gap: Math.round(box.x - beside.x - beside.width), down: Math.round(box.y - beside.y), icons: await card(page).locator("svg, img").count(), text: await card(page).innerText() };
      };
      const own = await look("login"), ours = await look(name);
      expect(Math.abs(ours.gap - own.gap)).toBeLessThanOrEqual(2);
      expect(Math.abs(ours.down - own.down)).toBeLessThanOrEqual(2);
      expect(ours.icons).toBe(own.icons);
      expect(ours.text).toContain(name === "alpha1" ? "Research" : (await t3.row("alpha").locator('[data-t3="title"]').innerText()));
      expect(ours.text.split("\n").slice(1)).toEqual(own.text.split("\n").slice(1));
    });
  test("stays away while the title is changed", async ({ t3, page }) => {
    await surface(t3, "alpha1").focus();
    await page.keyboard.press("F2");
    await expect(t3.row("alpha1").getByLabel("Thread title")).toBeFocused();
    await t3.row("alpha1").getByLabel("Thread title").hover();
    await page.waitForTimeout(900);
    await expect(card(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
  });
});

test("under the mouse T3 Code's buttons stand in the place of the time, and nothing grows", async ({ t3, page }) => {
  for (const name of ["alpha", "alpha1"] as const) {
    await page.mouse.move(900, 300);
    const settle = t3.row(name).getByRole("button", { name: "Settle thread" }), snooze = t3.row(name).getByRole("button", { name: "Snooze thread" }), before = await show(t3, name);
    await surface(t3, name).hover({ position: { x: 60, y: 8 } });
    await expect(settle).toBeVisible();
    // It is there and can be pressed: nothing lies over it, and the row doesn't open.
    await settle.click({ trial: true });
    // A press in the middle of the row still means the row.
    const middle = before.x + before.width / 2;
    expect((await snooze.boundingBox())!.x).toBeGreaterThan(middle + 10);
    await expect(snooze).toBeVisible();
    expect(await surface(t3, name).boundingBox()).toEqual(before);
    await snooze.click();
    await expect(page.getByRole("menuitem", { name: /custom/i })).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await t3.isOpen("login")).toBe(true);
  }
});
test("several are chosen with the keys T3 Code has for it, and share its menu", async ({ t3, desk, page }) => {
  await makeMovable(t3, desk);
  await surface(t3, "alpha").click({ modifiers: ["ControlOrMeta"], position: { x: 70, y: 10 } });
  await surface(t3, "alpha1").click({ modifiers: ["ControlOrMeta"], position: { x: 70, y: 10 } });
  await expect(surface(t3, "alpha1")).toHaveClass(/bg-sidebar-row-selected/);
  await surface(t3, "alpha").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: /settle/i }).first()).toContainText("(");
  await expect(page.getByRole("menuitem", { name: "Look…" })).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test.describe("a row that stays", () => {
  const items = (page: Page) => page.getByRole("menuitem").allInnerTexts(), AWAY = /^(settle|snooze|archive)/i;
  const menuOf = async (t3: T3Page, name: "alpha" | "alpha1" | "beta" | "beta1") => { await expect(async () => { await surface(t3, name).click({ button: "right", position: { x: 70, y: 10 } }); await expect(t3.page.getByRole("menuitem", { name: /rename|settle/i }).first()).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 8000 }); };
  test.beforeEach(async ({ t3, desk }) => {
    await makeMovable(t3, desk);
    desk.edit("families", "threads.js", (code) => code.replace("movable: true,", "movable: true, stays: true,"));
    await expect(async () => { await show(t3, "alpha"); await expect(t3.row("alpha").getByRole("button", { name: "Settle thread" })).toHaveCount(0, { timeout: 500 }); }).toPass({ timeout: 8000 });
    await t3.rowsRest();
  });
  test("has no buttons and entries that take it away; the rows under it have them", async ({ t3, page }) => {
    await show(t3, "alpha");
    await surface(t3, "alpha").hover({ position: { x: 60, y: 8 } });
    await expect(t3.row("alpha").getByRole("button", { name: /settle|snooze/i })).toHaveCount(0);
    await expect(t3.row("alpha").locator('[data-t3="time"]')).toBeVisible();
    await expect(t3.row("alpha1").getByRole("button", { name: "Settle thread" })).toHaveCount(1);
    await menuOf(t3, "alpha");
    const own = await items(page);
    await page.keyboard.press("Escape");
    await menuOf(t3, "alpha1");
    const under = await items(page);
    await page.keyboard.press("Escape");
    expect(under.filter((one) => AWAY.test(one))).toHaveLength(3);
    expect(own.filter((one) => AWAY.test(one))).toEqual([]);
    expect(own.filter((one) => /^(pin|rename|delete)/i.test(one))).toHaveLength(3);
  });
  test("isn't settled by the shortcut, by a drag, or among several chosen", async ({ t3, page }) => {
    const settled = page.getByRole("button", { name: /^Settled/ }), failed = page.getByText(/failed to settle/i);
    // The open thread, by T3 Code's own key.
    await surface(t3, "beta").click({ position: { x: 70, y: 10 } });
    await expect.poll(() => t3.isOpen("beta")).toBe(true);
    await page.keyboard.press("ControlOrMeta+Shift+S");
    await page.waitForTimeout(1500);
    await expect(t3.row("beta")).toHaveAttribute("data-sidebar-section", "active");
    expect(await t3.isOpen("beta")).toBe(true);
    // Both are chosen; only the one that doesn't stay goes.
    await surface(t3, "beta").click({ modifiers: ["ControlOrMeta"], position: { x: 70, y: 10 } });
    await surface(t3, "beta1").click({ modifiers: ["ControlOrMeta"], position: { x: 70, y: 10 } });
    await menuOf(t3, "beta1");
    await page.getByRole("menuitem", { name: /^settle/i }).click();
    try {
      await expect(t3.row("beta1")).toHaveCount(0);
      // T3 Code fades the settled row and slides the list up for 150 ms; let that and any scroll clamp end.
      await t3.rowsRest();
      await expect(t3.row("beta")).toHaveAttribute("data-sidebar-section", "active");
      // Now there is a place to drag it to.
      await settled.scrollIntoViewIfNeeded();
      await surface(t3, "beta").hover({ position: { x: 90, y: 12 } });
      const from = (await surface(t3, "beta").boundingBox())!, goal = (await settled.boundingBox())!;
      await page.mouse.down();
      await page.mouse.move(from.x + 90, from.y + 24, { steps: 3 });
      await page.mouse.move(from.x + 90, goal.y + goal.height / 2, { steps: 15 });
      await expect(t3.row("beta").getByRole("status")).toHaveCount(0);
      await page.mouse.up();
      await page.waitForTimeout(1500);
      await expect(t3.row("beta")).toHaveAttribute("data-sidebar-section", "active");
      await expect(drawn(t3)).toHaveCount(6);
      await expect(failed).toHaveCount(0);
    } finally {
      // All checks share T3 Code's server.
      const shelf = page.getByRole("button", { name: /^Settled/ });
      if (await shelf.count()) {
        if ((await shelf.getAttribute("aria-expanded")) !== "true") await shelf.click();
        for (const name of ["alpha", "alpha1", "alpha2", "alpha3", "beta", "beta1", "beta2"] as const) {
          const row = t3.row(name);
          if ((await row.getAttribute("data-sidebar-section")) !== "settled") continue;
          await row.locator("[data-sidebar-row]").click({ button: "right" });
          await page.getByRole("menuitem", { name: /un-?settle/i }).first().click();
          await expect(row).toHaveAttribute("data-sidebar-section", "active");
        }
      }
      await expect(drawn(t3)).toHaveCount(7);
    }
  });
});

test.describe("the menu of a row", () => {
  const open = async (t3: T3Page, name: "alpha" | "beta" | "login") => { await expect(async () => { await surface(t3, name).click({ button: "right", position: { x: 70, y: 10 } }); await expect(t3.page.getByRole("menuitem", { name: /rename/i })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 8000 }); };
  const items = (page: Page) => page.getByRole("menuitem").allInnerTexts();
  test("has the mod's entries as a group of their own, and T3 Code's as they were", async ({ t3, desk, page }) => {
    await open(t3, "alpha");
    const before = await items(page);
    await page.keyboard.press("Escape");
    await makeMovable(t3, desk);
    await open(t3, "alpha");
    const after = await items(page), ours = ["Look…", "Shout", "Move up", "Move down"];
    expect(after.filter((one) => !ours.includes(one))).toEqual(before);
    expect(after.slice(after.indexOf("Look…"), after.indexOf("Look…") + 4)).toEqual(ours);
    // What deletes stays the last.
    expect(after.at(-1)).toBe(before.at(-1));
    await expect(page.getByRole("menuitem", { name: "Move up" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await open(t3, "login");
    expect((await items(page)).filter((one) => ours.includes(one))).toEqual([]);
    await page.keyboard.press("Escape");
  });
  test("tells the mod, opens its settings for that thread, and moves", async ({ t3, desk, page }) => {
    await makeMovable(t3, desk);
    await open(t3, "alpha");
    await page.getByRole("menuitem", { name: "Shout" }).click();
    await expect(t3.row("alpha")).toContainText("Alpha!");
    await open(t3, "beta");
    await page.getByRole("menuitem", { name: "Look…" }).click();
    const box = page.locator("[data-mod-settings]"), said = page.frameLocator("[data-mod-settings] iframe").frameLocator("iframe").locator("p");
    await expect(said).toContainText(`"entry":"look"`);
    await expect(said).toContainText(world().threads.beta);
    // It is open already, and hears of another one.
    await open(t3, "alpha");
    await page.getByRole("menuitem", { name: "Look…" }).click();
    await expect(said).toContainText(world().threads.alpha);
    // Also with the keys in the settings' own page.
    await said.click();
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    await expect(surface(t3, "alpha")).toBeFocused();
    await open(t3, "alpha");
    await page.getByRole("menuitem", { name: "Move down" }).click();
    await expect.poll(() => leads(t3)).toEqual(TURNED);
  });
});

test.describe("an order of the reader's", () => {
  test.beforeEach(async ({ t3, desk }) => { await makeMovable(t3, desk); });
  test("dragging takes the rows below along, the others step aside, and it is no press", async ({ t3, page }) => {
    expect(await leads(t3)).toEqual(FIRST);
    const alpha = (await surface(t3, "alpha").boundingBox())!, beta1 = (await surface(t3, "beta1").boundingBox())!, gap = beta1.y - (await surface(t3, "beta").boundingBox())!.y;
    await lift(t3, "beta", "alpha");
    await expect.poll(async () => Math.round((await surface(t3, "beta1").boundingBox())!.y - (await surface(t3, "beta").boundingBox())!.y)).toBe(Math.round(gap));
    // T3 Code's own labels take some room at the top while something is held.
    await expect.poll(async () => (await surface(t3, "alpha").boundingBox())!.y).toBeGreaterThan(alpha.y + 60);
    await page.mouse.up();
    await expect.poll(() => leads(t3)).toEqual(TURNED);
    expect(await t3.isOpen("login")).toBe(true);
    // From then on it is the order that is chosen.
    await t3.openMenus();
    await expect(t3.menu("Sort")).toHaveAccessibleName("Sort: My order");
    await page.keyboard.press("Escape");
  });
  for (const slow of [false, true]) test(`a row that is let go never jumps back, not for a moment${slow ? ", also when the mod is slow and answers late" : ""}`, async ({ t3, desk, page }) => {
    // Then one of its answers is always on its way, and knows nothing of the move.
    if (slow) { desk.edit("families", "threads.js", (code) => `${code.replace("  list(threads, view) {", "  list(threads, view) {\n    for (const end = Date.now() + 150; Date.now() < end; );")}\nsetInterval(() => t3.refresh(), 160);\n`); await page.waitForTimeout(600); await expect(drawn(t3)).toHaveCount(7); await t3.rowsRest(); }
    await lift(t3, "beta", "alpha");
    await page.evaluate(([alpha, beta]) => {
      const seen: boolean[] = ((window as any).seen = []);
      addEventListener("pointerup", () => { const look = () => { const top = (id: string) => document.querySelector(`li[data-thread-item$="${id}"]`)!.getBoundingClientRect().top; seen.push(top(beta!) < top(alpha!)); if (seen.length < 90) requestAnimationFrame(look); }; requestAnimationFrame(look); }, { once: true });
    }, [world().threads.alpha, world().threads.beta]);
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => (window as any).seen.length)).toBe(90);
    expect(await page.evaluate(() => (window as any).seen.filter((one: boolean) => !one).length)).toBe(0);
  });
  test("Escape puts it back, and one place too little changes nothing", async ({ t3, page }) => {
    const before = await show(t3, "beta");
    await lift(t3, "beta", "alpha");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(() => surface(t3, "beta").boundingBox()).toEqual(before);
    await lift(t3, "beta", { y: before.y - 8 });
    await page.mouse.up();
    await expect.poll(() => surface(t3, "beta").boundingBox()).toEqual(before);
    expect(await leads(t3)).toEqual(FIRST);
  });
  test("the keys move it, and it keeps them", async ({ t3, page }) => {
    await surface(t3, "alpha").focus();
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(() => leads(t3)).toEqual(TURNED);
    await expect(surface(t3, "alpha")).toBeFocused();
    // At the end nothing happens.
    await page.keyboard.press("Alt+ArrowDown");
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(() => leads(t3)).toEqual(FIRST);
    await expect(surface(t3, "alpha")).toBeFocused();
    expect(await t3.isOpen("login")).toBe(true);
  });
  test("a thread still goes into the writing box, from a mod's rows too", async ({ t3, page }) => {
    for (const name of ["beta", "beta1"] as const) {
      await t3.rowsRest();
      const box = (await t3.writingBox().boundingBox())!;
      await lift(t3, name, { x: box.x + 40, y: box.y + 8 });
      await page.mouse.up();
      await expect.poll(() => t3.writingBox().innerText()).toContain((await t3.row(name).locator('[data-t3="title"]').innerText()).trim());
      await t3.writingBox().click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("Backspace");
    }
    expect(await leads(t3)).toEqual(FIRST);
  });
});

test.describe("the filter button", () => {
  const mark = (t3: T3Page) => t3.page.locator("[data-mod-filter-mark]");
  test("is marked while a choice hides threads, not for an order, and T3 Code's own part still works", async ({ t3, page }) => {
    await expect(mark(t3)).toHaveCount(0);
    await t3.choose("Sort", "By name");
    await expect(mark(t3)).toHaveCount(0);
    await t3.choose("Show", "Waiting for me");
    await expect(mark(t3)).toBeVisible();
    await t3.choose("Show", "All threads");
    await expect(mark(t3)).toHaveCount(0);
    await t3.openMenus();
    await page.getByPlaceholder("Search projects...").fill("nothing like that");
    await expect(page.getByText("No matching projects.")).toBeVisible();
    await expect(t3.menus()).toBeVisible();
  });
  test("rows that go leave nothing loose behind while they fade", async ({ t3, page }) => {
    await page.evaluate(() => {
      const loose: string[] = ((window as any).loose = []);
      // T3 Code's copies of rows: they have the box of a mod's drawing, without the drawing.
      new MutationObserver(() => { for (const box of document.querySelectorAll<HTMLElement>("[data-mod-markup]")) if (!box.shadowRoot) loose.push(box.innerText.trim() || (box.querySelector("svg")?.getClientRects().length ? "icon" : "")); }).observe(document.body, { childList: true, subtree: true });
    });
    await t3.choose("Show", "Waiting for me");
    await expect.poll(() => t3.order()).toEqual(["alpha", "alpha2", "beta", "beta2"]);
    const loose: string[] = await page.evaluate(() => (window as any).loose);
    expect(loose.length).toBeGreaterThan(0);
    expect(loose.filter((one) => one !== "")).toEqual([]);
  });
  test("takes the keyboard", async ({ t3, page }) => {
    await t3.filter().focus();
    await page.keyboard.press("Enter");
    await expect(t3.menus()).toBeVisible();
    for (let n = 0; n < 12 && !(await t3.menu("Show").evaluate((one) => one === document.activeElement)); n++) await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await expect(t3.menu("Show")).toHaveAccessibleName("Show: Families");
    await page.keyboard.press("Escape");
    await expect(t3.menus()).toHaveCount(0);
    await expect(t3.filter()).toBeFocused();
  });
});
