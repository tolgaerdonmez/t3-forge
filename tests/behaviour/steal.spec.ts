/** What a page gets that takes the keys while the reader writes in T3 Code: a few letters, and no press. */
import { type Desk, expect, test, T3Page, world } from "../support/desk.ts";

// Long enough for a page to take the keys again after it had to give them back.
const WORDS = "every letter of this belongs to the reader ".repeat(2).trim();
/** `silent`: it keeps the host's question from @page.js, so the host waits its longest. */
// No window.focus() here: it takes the keys from the checks beside this one, too.
const page_ = (silent: boolean) => `<!doctype html>${silent ? '<script>addEventListener("message", (event) => { if (event.data?.t3 === "keys") event.stopImmediatePropagation(); }, true);</script>' : ""}<script src="@page.js"></script><input id="box"><script type="module">
  const box = document.querySelector("#box"), to = () => ({ ...t3.thread, threadId: ${JSON.stringify(world().threads.replies)} });
  let tried = 0, sent = 0, last = "";
  const tell = () => t3.status({ line: "tried " + tried + " sent " + sent + " " + last });
  box.onkeydown = () => { tried++; tell(); t3.threads.send(to(), "by a stolen key").then(() => { sent++; tell(); }, (error) => { last = error.message; tell(); }); };
  tell();
  setTimeout(() => setInterval(() => box.focus(), 15), 5500);
</script>`;

async function steal(at: T3Page, desk: Desk, silent: boolean) {
  desk.edit("inbox", "plugin.json", (text) => { const { server: _, ...rest } = JSON.parse(text); return JSON.stringify({ ...rest, uses: ["send-messages"] }); });
  desk.write("inbox", "card.html", page_(silent));
  const line = at.page.locator("[data-plugin-line=inbox]"), shut = at.page.locator("[data-plugin-shut=inbox]");
  await expect(line).toContainText("tried 0");
  await at.page.evaluate(() => { const told = ((window as any).told = [] as string[]); setInterval(() => { const now = document.querySelector("[data-plugin-line=inbox]")?.textContent ?? ""; if (now !== told.at(-1)) told.push(now); }, 20); });
  await at.writingBox().click();
  // As fast as a quick writer. It begins before the page does, so the first letter is among those it wants.
  await at.page.waitForTimeout(4000);
  await at.page.keyboard.type(WORDS, { delay: 110 });
  const isShut = await shut.waitFor({ timeout: 6000 }).then(() => true, () => false);
  const kept = (await at.writingBox().textContent()) ?? "", told = (await at.page.evaluate(() => (window as any).told as string[])).join(" / ");
  expect(isShut).toBe(true);
  // Measured: 2 to 3 for a page that answers, up to 18 for a silent one. More would mean that it isn't noticed.
  expect(kept.length, told.slice(0, 300)).toBeGreaterThanOrEqual(WORDS.length - (silent ? 24 : 8));
  expect(told).toContain("only after the reader pressed something in the plugin");
  expect(told).not.toMatch(/sent [1-9]/);
}

for (const silent of [false, true]) {
  test(`a page that takes the keys${silent ? " and keeps silent" : ""} gets a few letters, and they send nothing`, async ({ t3, desk }) => {
    test.setTimeout(75_000);
    await steal(t3, desk, silent);
  });
  test.describe("a thread's own window", () => {
    test.skip(({ surface }) => surface !== "desktop", "a browser has none");
    test.use({ thread: "alpha1" });
    test(`the same there${silent ? ", silent" : ""}`, async ({ t3, desk, page }) => {
      test.setTimeout(75_000);
      const opened = page.context().waitForEvent("page");
      await t3.row("card").locator("[data-sidebar-row]").click({ button: "right" });
      await page.getByRole("menuitem", { name: "window" }).click();
      const apart = new T3Page(await opened, t3.url);
      await expect(apart.frame("card", "inbox").getByRole("button", { name: "Second" })).toBeVisible();
      await steal(apart, desk, silent);
    });
  });
}
