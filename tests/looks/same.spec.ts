/** Without plugins, the page has to be T3 Code's own, pixel by pixel. */
import { startFront } from "../support/front.ts";
import { expect, test, world } from "../support/desk.ts";

const thread = () => `/${world().environmentId}/${encodeURIComponent(world().threads.card)}`;
const SCREENS: Record<string, { at: () => string; ready: string; dark?: boolean; phone?: boolean }> = {
  thread: { at: thread, ready: "[data-chat-composer-form]" },
  "thread, dark": { at: thread, ready: "[data-chat-composer-form]", dark: true },
  "thread, phone": { at: thread, ready: "[data-chat-composer-form]", phone: true },
  start: { at: () => "/", ready: "[data-chat-composer-form]" },
  settings: { at: () => "/settings/general", ready: "[data-settings-page-scroll]" },
};
for (const [name, { at, ready, dark, phone }] of Object.entries(SCREENS))
  test(`${name} is the same with and without the host`, async ({ browser }) => {
    const shots = await Promise.all([world().plain, world().ours].map(async (folder) => {
      const front = await startFront(folder, world().port);
      const context = await browser.newContext({ storageState: world().state, colorScheme: dark ? "dark" : "light", reducedMotion: "reduce", viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 } });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date("2030-01-01T12:00:00Z"));
      await page.goto(front.url + at());
      await page.locator(ready).first().waitFor();
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      // The same picture twice in a row: nothing moves or loads any more.
      let shot = await page.screenshot({ animations: "disabled", caret: "hide" });
      for (let tries = 0; tries < 20; tries++) { await page.waitForTimeout(150); const next = await page.screenshot({ animations: "disabled", caret: "hide" }); if (next.equals(shot)) break; shot = next; }
      await context.close();
      await front.close();
      return shot;
    }));
    if (!shots[0]!.equals(shots[1]!)) await Promise.all([test.info().attach("T3 Code", { body: shots[0]!, contentType: "image/png" }), test.info().attach("with the host", { body: shots[1]!, contentType: "image/png" })]);
    expect(shots[0]!.equals(shots[1]!), "both pictures are the same").toBe(true);
  });
