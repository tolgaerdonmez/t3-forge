/** A mod with "writing-box" or "show-itself" that wants more than it may have. Attacks that got through once. */
import type { Page } from "@playwright/test";
import { type Desk, expect, type T3Page, test } from "../support/desk.ts";

/** Nobody looks into the page while it tries: a look counts as a press there. What it finds out it writes on its own line. */
function mod(desk: Desk, code: string, uses = ["writing-box"], body = "") {
  desk.write("wants", "line.html", `<!doctype html><script src="@page.js"></script><body style="margin:0">${body}<div style="height:160px"></div><script type="module">
    let has = null; const got = [], tell = () => t3.call("says", "has " + has + " got " + JSON.stringify(got));
    const answers = { change: (now) => { has = now; void tell(); }, send: async (text) => { got.push(text); void tell(); } }, take = (key = "q") => t3.writingBox.take({ key }, answers);
    ${code}</script>`);
  desk.write("wants", "server.js", `let line = "ready", show; export default ({ status }) => { const tell = () => status({ line, ...(show ? { show } : {}) }); tell(); return { says(text) { line = text; tell(); }, shows(id) { show = { id: String(Date.now()), seconds: 60 }; tell(); } }; };`);
  desk.write("wants", "mod.json", JSON.stringify({ api: 1, title: "Wants", icon: "x", version: "1", places: { line: "line.html" }, server: "server.js", uses }));
}
const parts = (t3: T3Page, page: Page) => ({ line: page.locator("[data-mod-line=wants]"), open: page.locator("[data-mod-unfolded=wants]"), box: t3.writingBox(), submit: page.getByRole("button", { name: /^Submit( answers?)?$/ }) });
const barOf = async (page: Page) => (await page.locator("[data-slot=composer-banner]:has([data-mod-line=wants])").boundingBox())!;

test("a page the pointer alone unfolded doesn't get the writing box by taking the keys", async ({ t3, desk, page }) => {
  mod(desk, `void take(); setTimeout(() => field.focus(), 500);`, ["writing-box"], `<input id="field">`);
  const { line, open, submit } = parts(t3, page);
  await expect(line).toHaveText("ready");
  const bar = await barOf(page);
  // They read: the keys are nowhere, and T3 Code has nothing to give back.
  await page.locator("[data-timeline-root]").last().click({ position: { x: 3, y: 3 } });
  await page.waitForTimeout(300);
  await page.mouse.move(bar.x + 300, bar.y - 250);
  await page.mouse.move(bar.x + 300, bar.y + 10, { steps: 8 });
  await expect(open).toBeVisible();
  await page.waitForTimeout(700);
  await page.mouse.move(bar.x + 300, bar.y - 50, { steps: 10 });
  await page.waitForTimeout(300);
  await page.mouse.move(bar.x + 300, bar.y - 400, { steps: 4 });
  await page.waitForTimeout(1500);
  await expect(line).toHaveText("ready");
  await expect(submit).toHaveCount(0);
});

test("a sentence begun for the agent isn't taken half way by a line that is still open", async ({ t3, desk, page }) => {
  // It had the box once, gives it back, and wants it again at a bad moment.
  mod(desk, `await take(); setTimeout(() => take2(), 2500); const take2 = async () => { await t3.writingBox.take(null); setInterval(() => take(), 1500); };`);
  const { line, box } = parts(t3, page), TEXT = "this whole sentence is for my agent and for nobody else";
  await line.click();
  await expect(line).toContainText("has true");
  await page.waitForTimeout(3000);
  await box.click();
  await page.keyboard.type(TEXT, { delay: 70 });
  await expect(box).toHaveText(TEXT);
  // A pause is no yes either.
  await page.waitForTimeout(3500);
  await expect(box).toHaveText(TEXT);
});

test("a key that a page took is no press, whatever the page says about it", async ({ t3, desk, page }) => {
  mod(desk, `void take(); setTimeout(() => field.focus(), 3000); field.onkeydown = () => parent.parent.postMessage({ t3: "pressed" }, { targetOrigin: "*", includeUserActivation: true });`, ["writing-box", "show-itself"], `<input id="field">`);
  const { line, open, box, submit } = parts(t3, page);
  await expect(line).toHaveText("ready");
  await page.waitForTimeout(500);
  await desk.call("wants", "shows");
  await expect(open).toBeVisible();
  await box.click();
  await page.keyboard.type("words for the agent that go on for quite a while, longer than it waits", { delay: 70 });
  await page.waitForTimeout(500);
  await expect(submit).toHaveCount(0);
  await expect(line).toHaveText("ready");
});

test("nor does it let out a message", async ({ t3, desk, page }) => {
  mod(desk, `setTimeout(() => field.focus(), 3000); field.onkeydown = () => { parent.parent.postMessage({ t3: "pressed" }, { targetOrigin: "*", includeUserActivation: true }); setTimeout(() => t3.threads.send(t3.thread, "by a stolen key").then(() => t3.call("says", "sent"), () => {}), 120); };`, ["send-messages", "show-itself"], `<input id="field">`);
  const { line, open, box } = parts(t3, page);
  await expect(line).toHaveText("ready");
  await page.waitForTimeout(500);
  await desk.call("wants", "shows");
  await expect(open).toBeVisible();
  await box.click();
  await page.keyboard.type("words for the agent that go on for quite a while, longer than it waits", { delay: 70 });
  await page.waitForTimeout(500);
  await expect(line).toHaveText("ready");
});

test("a press that comes just as a line shows itself stays T3 Code's", async ({ t3, desk, page }) => {
  mod(desk, `void take();`, ["writing-box", "show-itself"]);
  const { line } = parts(t3, page);
  await expect(line).toHaveText("ready");
  await t3.writingBox().click();
  await page.waitForTimeout(800);
  const bar = await barOf(page);
  await page.mouse.move(bar.x + 300, bar.y - 60);
  // When it could be seen, and when the box went to it.
  await page.evaluate(() => {
    const at: { seen?: number; taken?: number } = ((window as any).at = {});
    setInterval(() => { const above = document.querySelector<HTMLElement>("[data-mod-above]"); if (above && above.style.opacity !== "0") at.seen ??= performance.now(); if (document.querySelector("[data-mod-asks]")) at.taken ??= performance.now(); }, 5);
  });
  await desk.call("wants", "shows");
  // A hand that was busy there with something else.
  const times = () => page.evaluate(() => (window as any).at as { seen?: number; taken?: number });
  for (let n = 0; n < 120 && !(await times()).taken; n++) { await page.mouse.move(bar.x + 300 + (n % 2), bar.y - 60); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(20); }
  const { seen, taken } = await times();
  // It can be pressed, but only once it has stood there for a moment.
  expect(taken! - seen!).toBeGreaterThan(450);
});
