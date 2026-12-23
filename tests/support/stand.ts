/** cli/stand/ for Playwright: the plugin API is checked without T3 Code. */
import { type FrameLocator, type Page, test as base } from "@playwright/test";
import { pluginAddress, startStand } from "../../cli/stand/stand.ts";
import type { FromPlugin, ThreadInfo } from "../../shared/protocol.ts";
import { Desk } from "./desk.ts";

export { thread } from "../../cli/stand/stand.ts";
export class Stand {
  readonly page: Page;
  readonly desk: Desk;
  constructor(page: Page, desk: Desk) { this.page = page; this.desk = desk; }
  get frame(): FrameLocator { return this.page.frameLocator("iframe").frameLocator("iframe"); }
  async address(id: string, file: string) { return pluginAddress(new URL(this.desk.hubUrl).port, (await this.desk.plugin(id))!.base, file); }
  async show(id: string, file: string) { await this.page.evaluate(([src, key]) => (window as any).show(src, key), [await this.address(id, file.startsWith("@") ? file : `@frame?file=${file}`), this.desk.key]); }
  async list(id: string, file: string, threads: ThreadInfo[], view: Record<string, unknown> = {}, place = "list") {
    await this.page.evaluate((value) => { (window as any).threads = value; }, { threads, view, language: "en" });
    await this.show(id, `@list.html?file=${file}&place=${place}`);
  }
  tell = (message: unknown) => this.page.evaluate((value) => (window as any).tell(value), message);
  heard = (): Promise<FromPlugin[]> => this.page.evaluate(() => (window as any).heard);
}
export const test = base.extend<{ desk: Desk; stand: Stand }>({
  desk: async ({}, use) => { const desk = new Desk(); await use(desk); await desk.close(); },
  stand: async ({ desk, page }, use) => {
    const { url, close } = await startStand();
    await desk.startHub([url]);
    await page.goto(url);
    await use(new Stand(page, desk));
    await close();
  },
});
export { expect } from "@playwright/test";
