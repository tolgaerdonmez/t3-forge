/** Once per run: the test server and one sign-in that every check shares. */
import path from "node:path";
import { chromium } from "@playwright/test";
import { startFront } from "./front.ts";
import { startT3, t3Command } from "./t3.ts";

export default async function setup() {
  const { CHECK_T3: checkout, CHECK_OURS: ours, CHECK_PLAIN: plain } = process.env as Record<string, string>;
  const t3 = await startT3(checkout!), front = await startFront(ours!, t3.port), state = path.join(t3.home, "signed-in.json");
  const browser = await chromium.launch();
  try {
    const link = JSON.parse(await t3Command(checkout!, t3.home, ["auth", "pairing", "create", "--base-url", front.url, "--json"])) as Record<string, unknown>;
    const page = await browser.newPage();
    await page.goto(Object.values(link).find((value): value is string => typeof value === "string" && value.startsWith("http"))!);
    const threads = page.locator("li[data-thread-item]").first(), confirm = page.getByRole("button", { name: /continue|pair|connect/i }).first();
    await threads.or(confirm).first().waitFor({ timeout: 30_000 });
    if (!(await threads.isVisible())) { await confirm.click(); await threads.waitFor(); }
    // A look at every thread, so "new answer" marks are gone before anything is compared.
    for (const id of Object.values(t3.threads)) { await page.goto(`${front.url}/${t3.environmentId}/${encodeURIComponent(id)}`); await page.locator("[data-chat-composer-form]").waitFor(); }
    // Every check's page has an address of its own, but they share the cookie of 127.0.0.1.
    const { cookies } = await page.context().storageState();
    await (await import("node:fs/promises")).writeFile(state, JSON.stringify({ cookies, origins: [] }));
  } finally { await browser.close(); await front.close(); }
  const { port, environmentId, threads } = t3;
  process.env.CHECK_WORLD = JSON.stringify({ port, environmentId, threads, state, ours, plain });
  return t3.close;
}
