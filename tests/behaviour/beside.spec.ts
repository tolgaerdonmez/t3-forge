/** A plugin's drawing beside a thread's latest answer. */
import type { Locator, Page } from "@playwright/test";
import { expect, type T3Page, test, world } from "../support/desk.ts";

test.use({ plugins: ["inbox"], thread: "libraries" });
const plugin = (more: object = {}) => JSON.stringify({ api: 1, title: "Beside", icon: "x", version: "0", places: { beside: "beside.js" }, ...more });
/** Draws in the threads named, and says how the thread stands. */
const drawing = (...threads: ("libraries" | "alpha2" | "login" | "replies")[]) => `export default { beside: ({ threadId, status }) => (${JSON.stringify(threads.map((name) => world().threads[name]))}.includes(threadId) ? \`<b class="box">\${status}</b>\` : null) };`;
const BOX = ".box { display: block; width: 32px; height: 32px; margin: 2px 4px; overflow: hidden; font-size: 9px; background: rgb(200, 0, 0); }";
const drawn = (page: Page) => page.locator("[data-plugin-drawing=beside]"), answers = (page: Page) => page.locator('[data-timeline-row-kind="message"][data-message-role="assistant"]');
const words = (row: Locator) => row.locator("[data-thread-find-text]");
const left = async (row: Locator) => (await words(row).boundingBox())!.x;
/** Rows move while a check beside this one sends a message, and T3 Code ignores a press on a row that just moved. */
const go = (t3: T3Page, name: "notes" | "alpha2") => expect(async () => { await t3.rowsRest(); await t3.row(name).locator("[data-sidebar-row]").click(); await expect.poll(() => t3.isOpen(name), { timeout: 1000 }).toBe(true); }).toPass();
async function start(t3: T3Page, desk: import("../support/desk.ts").Desk, code = drawing("libraries", "alpha2", "login", "replies"), css = BOX) {
  await expect(answers(t3.page).first()).toBeVisible();
  const before = await left(answers(t3.page).last());
  desk.write("beside", "beside.css", css);
  desk.write("beside", "beside.js", code);
  desk.write("beside", "plugin.json", plugin());
  return before;
}

test("it stands beside the answer's first line, the chat makes room, and other chats don't", async ({ t3, desk, page }) => {
  const before = await start(t3, desk);
  await expect(drawn(page)).toHaveText("idle");
  await expect.poll(() => left(answers(page).last())).toBe(before + 43);
  const box = (await drawn(page).locator(".box").boundingBox())!, text = (await words(answers(page).last()).boundingBox())!;
  // Where the text stood before, its top at the first line.
  expect(box.x).toBe(before);
  expect(Math.abs(box.y - text.y)).toBeLessThanOrEqual(2);
  expect(box.x + box.width).toBeLessThan(text.x);
  await go(t3, "notes");
  await expect(answers(page).first()).toBeVisible();
  await expect(drawn(page)).toHaveCount(0);
  expect(await left(answers(page).last())).toBe(before);
  // A thread that waits for the reader says so, too.
  await go(t3, "alpha2");
  await expect(page.locator('[data-plugin-room="beside"]')).toHaveCount(1);
});

test.describe("a thread that answers", () => {
  test.use({ thread: "replies" });
  test("it moves to the next answer, shows how the thread stands, and no word moves", async ({ t3, desk, page }) => {
    // Two whole turns of the sample agent.
    test.slow();
    await start(t3, desk);
    await expect(drawn(page)).toHaveText("idle");
    // Nothing while it moves from one line to the next.
    const at = () => drawn(page).evaluate((one) => { const { timelineRowId: id, timelineRowKind: kind } = one.closest<HTMLElement>("[data-timeline-row-id]")?.dataset ?? {}; return { id, kind }; }), rowOf = async () => (await at()).id;
    const before = await rowOf();
    // Every frame: where each answer's text begins, and how wide it may be.
    await page.evaluate(() => {
      const seen = ((window as any).seen = {} as Record<string, string[]>);
      const look = () => { for (const row of document.querySelectorAll('[data-timeline-row-kind="message"][data-message-role="assistant"]')) { const box = row.querySelector("[data-thread-find-text]")!.getBoundingClientRect(), all = (seen[row.getAttribute("data-timeline-row-id")!] ??= []), now = `${box.x} ${box.width}`; if (all.at(-1) !== now) all.push(now); } requestAnimationFrame(look); };
      look();
    });
    const send = async (text: string) => { await t3.writingBox().click(); await page.keyboard.type(text); await page.keyboard.press("Enter"); };
    // The sample agent begins with the answer that is there already; the next one takes its time.
    await send("Once more");
    // At the answer, not at the line before it: a message sent too early would belong to the same turn.
    await expect.poll(async () => { const { id, kind } = await at(); return kind === "message" && id !== before; }, { timeout: 10_000 }).toBe(true);
    await expect(drawn(page)).toHaveText("idle", { timeout: 10_000 });
    const first = await rowOf();
    await send("Go on");
    // At once, at the line that says so, for the answer has no word yet.
    await expect(drawn(page)).toHaveText("working");
    await expect.poll(async () => (await at()).kind).toBe("working");
    // Both in the same moment: the chat still moves up.
    const { mark, box } = await drawn(page).evaluate((one) => { const [mark, box] = [one, one.closest("[data-timeline-row-id]")!].map((part) => { const { x, y, height } = part.getBoundingClientRect(); return { x, y, height }; }); return { mark: mark!, box: box! }; });
    expect(mark.x + 43).toBe(box.x);
    expect(mark.y + 30).toBeLessThanOrEqual(box.y + box.height);
    await expect(answers(page).filter({ hasText: "First I look at the notes" }).last()).toBeVisible({ timeout: 10_000 });
    await expect.poll(rowOf).not.toBe(first);
    const second = await rowOf();
    await expect(answers(page).filter({ hasText: "This is the second answer" }).last()).toBeVisible({ timeout: 10_000 });
    await expect.poll(rowOf).not.toBe(second);
    await expect(drawn(page)).toHaveText("idle", { timeout: 10_000 });
    await expect(drawn(page)).toHaveCount(1);
    expect(await answers(page).last().locator("[data-plugin-drawing]").count()).toBe(1);
    const seen = Object.values(await page.evaluate(() => (window as any).seen as Record<string, string[]>));
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.filter((places) => places.length > 1)).toEqual([]);
  });
});

test.describe("opened before", () => {
  test.use({ thread: "login" });
  test("an open chat gets its room at once when it opens again", async ({ t3, desk, page }) => {
    await start(t3, desk);
    await expect(drawn(page)).toBeVisible();
    await go(t3, "notes");
    await expect(drawn(page)).toHaveCount(0);
    await page.evaluate((id) => {
      const seen = ((window as any).seen = new Set<number>());
      const look = () => { if (location.href.includes(encodeURIComponent(id)) || location.href.includes(id)) for (const row of document.querySelectorAll('[data-message-role="assistant"] [data-thread-find-text]')) if (row.checkVisibility()) seen.add(row.getBoundingClientRect().x); requestAnimationFrame(look); };
      look();
    }, world().threads.login);
    await expect(async () => { await t3.rowsRest(); await t3.row("login").locator("[data-sidebar-row]").click(); await expect(drawn(page)).toBeVisible({ timeout: 1500 }); }).toPass();
    const at = await left(answers(page).last());
    // The answer can be read before the window has drawn it once.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.evaluate(() => [...((window as any).seen as Set<number>)])).toEqual([at]);
  });
});

test("what is too big is cut, and no code gets in", async ({ t3, desk, page }) => {
  await start(t3, desk, `export default { beside: () => '<div class="big" onclick="window.bad = 1"><img src="https://example.org/x.png" onerror="window.bad = 1">big</div>' };`, ".big { width: 400px; height: 400px; background: rgb(200, 0, 0); }");
  await expect(drawn(page)).toHaveText("big");
  const { width, height } = (await drawn(page).boundingBox())!;
  expect([width, height]).toEqual([43, 34]);
  expect(await drawn(page).evaluate((one) => one.querySelector("[data-plugin-markup]")!.shadowRoot!.innerHTML)).not.toMatch(/onclick|onerror|example\.org/);
  // The lowest answer there is, one line and nothing under it, must have room for it: T3 Code cuts at the row's end.
  const lowest = await answers(page).last().evaluate((row) => { const line = document.createElement("p"); line.textContent = "One line"; const text = row.querySelector("[data-thread-find-text]")!, high = parseFloat(getComputedStyle(text.querySelector("p") ?? text).lineHeight), { paddingTop, paddingBottom } = getComputedStyle(text.parentElement!); return high + parseFloat(paddingTop) + parseFloat(paddingBottom) + 8; });
  expect(lowest).toBeGreaterThanOrEqual(34);
  // The text beside it can still be reached.
  const text = (await words(answers(page).last()).boundingBox())!;
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x + 5, y + 8)?.closest("[data-thread-find-text]") !== null, text)).toBe(true);
});

for (const [what, code, message] of [["throws", `export default { beside() { throw new Error("boom"); } };`, /boom/], ["hangs", "export default { beside() { for (;;); } };", /no answer in 3 seconds/]] as const)
  test(`a drawing that ${what} leaves T3 Code's own chat, and its entry says why`, async ({ t3, desk, page }) => {
    const before = await start(t3, desk, code);
    await expect(t3.entry("beside")).toHaveAttribute("title", message, { timeout: 10_000 });
    await expect(t3.entry("beside").locator("[data-plugin-error]")).toBeVisible();
    expect(await left(answers(page).last())).toBe(before);
    // Mended, it is there without a new start of the page.
    desk.write("beside", "beside.js", drawing("libraries"));
    await expect(drawn(page)).toBeVisible();
    expect(await t3.stillHere()).toBe(true);
  });

test("on a phone it is there without the sidebar, and nothing sticks out", async ({ t3, desk, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(t3.address("libraries"));
  await start(t3, desk);
  await expect(drawn(page)).toHaveText("idle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
