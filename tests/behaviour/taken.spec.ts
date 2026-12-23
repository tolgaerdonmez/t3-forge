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

