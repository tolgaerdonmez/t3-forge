/** What stands out in a plugin's page inside T3 Code, in every state it can be brought into: under the pointer, with the focus, chosen, beside its neighbours. */
import type { FrameLocator, Page } from "@playwright/test";
import { allowedLooks, walk } from "../../cli/design-walk.ts";

export async function strange(page: Page, frame: FrameLocator): Promise<string[]> {
  const { variables, dark } = await frame.locator("html").evaluate((html) => ({ dark: html.hasAttribute("data-dark"), variables: Object.fromEntries([...(html as HTMLElement).style].filter((name) => name.startsWith("--")).map((name) => [name, (html as HTMLElement).style.getPropertyValue(name)])) }));
  return walk(page, frame, await allowedLooks(page.context().browser()!, variables, dark ? "dark" : "light"));
}
