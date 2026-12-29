/** Without mods, the page has to be T3 Code's own, pixel by pixel. */
import type { Page } from "@playwright/test";
import { expect, test, world } from "../support/desk.ts";
import { startFront } from "../support/front.ts";

const thread = () => `/${world().environmentId}/${encodeURIComponent(world().threads.card)}`;
// T3 Code colors code after the rest is there, so a thread is ready when the last block's text is; the highlighter can take seconds on a busy runner.
const SCREENS: Record<string, { at: () => string; ready: string; dark?: boolean; phone?: boolean }> = {
  thread: { at: thread, ready: "text=echo" },
  "thread, dark": { at: thread, ready: "text=echo", dark: true },
  "thread, phone": { at: thread, ready: "text=echo", phone: true },
  start: { at: () => "/", ready: "[data-chat-composer-form]" },
  settings: { at: () => "/settings/general", ready: "[data-settings-page-scroll]" },
};
const picture = (page: Page) => page.screenshot({ animations: "disabled", caret: "hide" });

for (const [name, { at, ready, dark, phone }] of Object.entries(SCREENS))
  test(`${name} is the same with and without the host`, async ({ browser }) => {
    test.setTimeout(45_000);
    const open = async (folder: string) => {
      const front = await startFront(folder, world().port);
      const context = await browser.newContext({ storageState: world().state, colorScheme: dark ? "dark" : "light", reducedMotion: "reduce", viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 } });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date("2030-01-01T12:00:00Z"));
      await page.goto(front.url + at());
      await page.locator(ready).first().waitFor({ timeout: 20_000 });
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      return { page, close: async () => { await context.close(); await front.close(); } };
    };
    const [theirs, ours] = await Promise.all([open(world().plain), open(world().ours)]);
    let shots: [Buffer, Buffer] | undefined, last: Buffer | undefined;
    // Equal and at rest: the same picture on both sides, twice in a row. A real difference never gets there.
    const settled = async () => {
      shots = await Promise.all([picture(theirs.page), picture(ours.page)]);
      const equal = shots[0].equals(shots[1]), rests = equal && last?.equals(shots[0]);
      last = equal ? shots[0] : undefined;
      return rests === true;
    };
    try { await expect.poll(settled, { message: "both pictures are the same", intervals: [200], timeout: 10_000 }).toBe(true); }
    catch (error) {
      for (const [index, side] of ["T3 Code", "with the host"].entries()) await test.info().attach(side, { body: shots![index]!, contentType: "image/png" });
      throw error;
    }
    await Promise.all([theirs.close(), ours.close()]);
  });
