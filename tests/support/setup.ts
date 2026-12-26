/** Once per run: the test server, with one sign-in that every check shares. */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import type { DesktopApp } from "./desktop/app.ts";
import { startFront } from "./front.ts";
import { startT3, type T3, t3Command } from "./t3.ts";

export const SIGNED_IN = "signed-in.json";
export default async function setup() {
  const { CHECK_T3: checkout, CHECK_OURS: ours, CHECK_PLAIN: plain, CHECK_DESKTOP_APP: app } = process.env as Record<string, string>;
  const { close, home, ...t3 } = await startT3(checkout!, (fresh, home) => signIn(checkout!, plain!, fresh, home));
  // T3 Code names its cookie after the port, which is another one in every run.
  const { auth } = (await (await fetch(`http://127.0.0.1:${t3.port}/api/auth/session`)).json()) as { auth: { sessionCookieName: string } };
  const file = path.join(home, SIGNED_IN), kept = JSON.parse(fs.readFileSync(file, "utf8")) as { cookies: { name: string }[] };
  fs.writeFileSync(file, JSON.stringify({ ...kept, cookies: kept.cookies.map((cookie) => ({ ...cookie, name: auth.sessionCookieName })) }));
  const window = JSON.parse(app ?? "null") as DesktopApp | null;
  const desktop = window ? { ...window, token: await t3Command(checkout!, home, ["auth", "session", "issue", "--token-only"]) } : null;
  process.env.CHECK_WORLD = JSON.stringify({ ...t3, t3Home: path.join(home, "t3/userdata"), state: path.join(home, SIGNED_IN), ours, plain, desktop, checkout: process.env.CHECK_PARTS ?? checkout });
  return close;
}

export async function signIn(checkout: string, pageFolder: string, t3: T3, home: string) {
  const front = await startFront(pageFolder, t3.port), browser = await chromium.launch();
  try {
    const link = JSON.parse(await t3Command(checkout, home, ["auth", "pairing", "create", "--base-url", front.url, "--json"])) as Record<string, unknown>;
    const page = await browser.newPage();
    await page.goto(Object.values(link).find((value): value is string => typeof value === "string" && value.startsWith("http"))!);
    // The link signs in by itself.
    await page.locator("li[data-thread-item]").first().waitFor({ timeout: 30_000 });
    // A look at every thread, so "new answer" marks are gone before anything is compared.
    for (const id of Object.values(t3.threads)) { await page.goto(`${front.url}/${t3.environmentId}/${encodeURIComponent(id)}`); await page.locator("[data-chat-composer-form]").waitFor(); }
    // Every check's page has an address of its own, but they share the cookie of 127.0.0.1.
    const { cookies } = await page.context().storageState();
    fs.writeFileSync(path.join(home, SIGNED_IN), JSON.stringify({ cookies, origins: [] }));
  } finally { await browser.close(); await front.close(); }
}
