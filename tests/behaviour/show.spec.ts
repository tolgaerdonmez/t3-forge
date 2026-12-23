/** Something new that shows itself above the writing box: when, for how long, and that it takes nothing from the reader. */
import type { Page } from "@playwright/test";
import { type Desk, expect, type T3Page, test, world } from "../support/desk.ts";

/** Writes down how it was opened, and asks for the writing box from the start, as a page would that wants to have it. */
const PAGE = `<!doctype html><script src="@page.js"></script><body style="margin:0"><p id="told"></p><p id="heard"></p><p id="has"></p><button id="pick" style="width:200px">pick</button><div style="height:80px"></div>
<script type="module">
  const told = [];
  t3.onOpen(({ show, action }) => { told.push(show ?? (action ? "action" : "line")); document.querySelector("#told").textContent = told.join(", "); });
  const ask = (ready) => t3.writingBox.take({ key: "q", options: 0, ready }, { change: (has) => { document.querySelector("#has").textContent = String(has); }, send: async (text) => { document.querySelector("#heard").textContent += "sent:" + text; } });
  document.querySelector("#pick").onclick = () => ask(true);
  void ask(false);
</script>`;
type Shows = Record<string, { line?: string; show?: { id: string; seconds: number } }>;
/** By a sample thread's name. */
const says = (desk: Desk, threads: Shows) => desk.data("news", "says.json", { threads: Object.fromEntries(Object.entries(threads).map(([name, line]) => [world().threads[name as "alpha"], line])) });
function news(desk: Desk, threads: Shows, uses = ["show-itself", "writing-box"]) {
  says(desk, threads);
  desk.write("news", "line.html", PAGE);
  desk.write("news", "server.js", `import fs from "node:fs"; import path from "node:path";
    export default ({ dataDir, status, watch }) => { const tell = () => { try { status(JSON.parse(fs.readFileSync(path.join(dataDir, "says.json"), "utf8"))); } catch { /* half written */ } }; tell(); watch(dataDir, tell); };`);
  desk.write("news", "mod.json", JSON.stringify({ api: 1, title: "News", icon: "inbox", version: "1", places: { line: "line.html" }, server: "server.js", uses }));
}
const parts = (t3: T3Page, page: Page) => ({ line: page.locator("[data-mod-line=news]"), open: page.locator("[data-mod-unfolded=news]"), here: t3.frame("unfolded", "news"), box: t3.writingBox(), left: page.locator("[data-mod-time-left]") });
const go = async (t3: T3Page, name: "alpha" | "beta") => { await t3.rowsRest(); await t3.row(name).click(); await expect.poll(() => t3.isOpen(name)).toBe(true); await expect(t3.writingBox()).toBeVisible(); };
const one = (id: string, seconds = 60) => ({ line: `${id} waits`, show: { id, seconds } });
/** Whether T3 Code's window is in front, as its page is told. */
const inFront = (page: Page, is: boolean) => page.evaluate((value) => { document.hasFocus = () => value; }, is);

test("what comes while its thread is open shows itself, what was there before doesn't", async ({ t3, desk, page }) => {
  news(desk, { alpha: one("old") });
  const { line, open, here } = parts(t3, page);
  await go(t3, "alpha");
  await expect(line).toHaveText("old waits");
  await page.waitForTimeout(800);
  await expect(open).toHaveCount(0);
  // Something else changed, but nothing is new.
  says(desk, { alpha: { ...one("old"), line: "old waits, changed" } });
  await expect(line).toHaveText("old waits, changed");
  await page.waitForTimeout(400);
  await expect(open).toHaveCount(0);
  // For another thread.
  says(desk, { alpha: one("old"), beta: one("there") });
  await page.waitForTimeout(800);
  await expect(open).toHaveCount(0);
  await go(t3, "beta");
  await expect(line).toHaveText("there waits");
  await page.waitForTimeout(800);
  await expect(open).toHaveCount(0);
  says(desk, { alpha: one("old"), beta: one("new") });
  await expect(here.locator("#told")).toHaveText("new");
  // The next one doesn't push it away, and doesn't come later either.
  says(desk, { alpha: one("old"), beta: one("newer") });
  await expect(line).toHaveText("newer waits");
  await page.waitForTimeout(500);
  await expect(here.locator("#told")).toHaveText("new");
  await line.click();
  await expect(open).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(open).toHaveCount(0);
});

test("a first line that shows itself above an empty chat, too", async ({ t3, desk, page }) => {
  news(desk, { alpha: {} });
  const { line, here } = parts(t3, page);
  await go(t3, "alpha");
  await page.waitForTimeout(800);
  await expect(line).toHaveCount(0);
  says(desk, { alpha: one("first") });
  await expect(here.locator("#told")).toHaveText("first");
});

test("the reader's sentence stays the agent's, whenever it comes", async ({ t3, desk, page }) => {
  news(desk, { alpha1: { line: "nothing new" } });
  const { line, open, here, box } = parts(t3, page), TEXT = "this sentence is for the agent and for nobody else";
  await t3.rowsRest(); await t3.row("alpha1").click(); await expect.poll(() => t3.isOpen("alpha1")).toBe(true);
  await expect(line).toBeVisible();
  // The thread's own messages first: they come a moment later and move everything.
  await expect(page.locator('[data-message-role="user"]').first()).toBeVisible();
  await box.click();
  const places = async () => [await line.boundingBox(), await box.boundingBox(), await page.locator("[data-timeline-root]").last().boundingBox()], before = await places();
  const typing = page.keyboard.type(TEXT, { delay: 45 });
  await page.waitForTimeout(500);
  says(desk, { alpha1: { ...one("new"), line: "nothing new" } });
  await expect(open).toBeVisible();
  await typing;
  await expect(box).toHaveText(TEXT);
  await expect(box).toBeFocused();
  await expect(here.locator("#has")).toHaveText("");
  // Nothing moved under them.
  expect(await places()).toEqual(before);
  // Only a press in it gives it the box, and what is begun there comes back. (Enter: threads.spec.ts, on a server of its own.)
  // A hand comes from the keys first: right after a letter a page could have taken the next one.
  await page.waitForTimeout(600);
  await here.locator("#pick").click();
  await expect(here.locator("#has")).toHaveText("true");
  await expect(box).toHaveText("");
  await line.click();
  await expect(open).toHaveCount(0);
  await expect(box).toHaveText(TEXT);
  await expect(here.locator("#heard")).toHaveCount(0);
});

test("it folds after its time, which stands still while T3 Code isn't in front", async ({ t3, desk, page }) => {
  news(desk, { alpha: { line: "nothing new" } });
  const { open, left } = parts(t3, page);
  await go(t3, "alpha");
  await page.mouse.move(700, 80);
  await page.waitForTimeout(500);
  await inFront(page, false);
  says(desk, { alpha: one("new", 3) });
  await expect(left).toBeVisible();
  await page.waitForTimeout(4500);
  await expect(open).toBeVisible();
  await inFront(page, true);
  const at = Date.now();
  await expect(open).toHaveCount(0);
  expect(Date.now() - at).toBeGreaterThan(2000);
  expect(Date.now() - at).toBeLessThan(5500);
});

for (const [name, turn] of Object.entries({
  "the pointer on the line": async ({ line }, page) => { const at = (await line.boundingBox())!; await page.mouse.move(at.x + 20, at.y - 200); await page.mouse.move(at.x + 20, at.y + 5, { steps: 6 }); },
  "the pointer in it": async ({ open }, page) => { await page.waitForTimeout(600); const at = (await open.boundingBox())!; await page.mouse.move(at.x + 200, at.y - 60); await page.mouse.move(at.x + 200, at.y + 60, { steps: 6 }); },
  "the keys": async ({ line, here }, page) => { await line.focus(); await expect(async () => { await page.keyboard.press("Tab"); await expect(here.locator("#pick")).toBeFocused({ timeout: 300 }); }).toPass({ timeout: 2500 }); },
  "a press": async ({ here }) => { await here.locator("#pick").click(); },
} satisfies Record<string, (parts: ReturnType<typeof parts>, page: Page) => Promise<void>>)) test(`${name} stops the time for good`, async ({ t3, desk, page }) => {
  news(desk, { alpha: { line: "nothing new" } });
  const all = parts(t3, page);
  await go(t3, "alpha");
  await page.mouse.move(700, 80);
  await page.waitForTimeout(500);
  await inFront(page, true);
  says(desk, { alpha: one("new", 3) });
  await expect(all.left).toBeVisible();
  await turn(all, page);
  await expect(all.left).toHaveCount(0);
  await page.mouse.move(700, 60, { steps: 5 });
  await page.waitForTimeout(4000);
  await expect(all.open).toBeVisible();
});

test("a pointer that only lies there doesn't keep it, and nothing shows itself without the right", async ({ t3, desk, page }) => {
  news(desk, { alpha: { line: "nothing new" } });
  const { line, open, left } = parts(t3, page);
  await go(t3, "alpha");
  await inFront(page, true);
  const at = (await line.boundingBox())!;
  await page.mouse.move(at.x + 200, at.y - 70);
  await page.waitForTimeout(500);
  says(desk, { alpha: one("new", 3) });
  await expect(left).toBeVisible();
  await expect(open).toHaveCount(0);
  news(desk, { alpha: { line: "without" } }, ["writing-box"]);
  await expect(line).toHaveText("without");
  await page.waitForTimeout(800);
  says(desk, { alpha: one("again", 3) });
  await expect(line).toHaveText("again waits");
  await page.waitForTimeout(800);
  await expect(open).toHaveCount(0);
});
