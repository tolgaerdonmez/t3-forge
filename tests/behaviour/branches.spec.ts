/** The Branches plugin with T3 Code's own server and worktrees, on an invented project. One after the other: they share it. */
import fs from "node:fs";
import path from "node:path";
import { expect, type Page, test as base } from "@playwright/test";
import { openShop, type Shop } from "../support/shop.ts";
import type { T3Page } from "../support/desk.ts";

const test = base.extend<{ view: { page: Page; t3: T3Page; show(branch: string): Promise<void> } }, { shop: Shop }>({
  shop: [async ({}, use) => { const shop = await openShop(); await use(shop); await shop.close(); }, { scope: "worker", timeout: 180_000 }],
  view: async ({ shop }, use) => { const view = await shop.open(); await use(view); await view.page.context().close(); },
});
test.describe.configure({ mode: "serial", timeout: 60_000 });
const SOON = { timeout: 20_000 };

async function panel({ t3, show }: { t3: T3Page; show(branch: string): Promise<void> }, branch = "dark-mode") {
  await show(branch);
  await t3.entry("branches").click();
  const frame = t3.frame("panel", "branches");
  await expect(frame.locator("[data-row=checkout]")).toContainText("Will collide", SOON);
  return Object.assign(frame, { row: (name: string) => frame.locator(`[data-row="${name}"]`), press: (name: string) => frame.getByRole("button", { name, exact: true }).click() });
}

test("T3 Code tells which folder each agent works in, and the panel says what is going on", async ({ shop, view }) => {
  const frame = await panel(view);
  await expect(frame.row("dark-mode")).toContainText("Will collide with Checkout: settings.tsx");
  await expect(frame.row("old-search")).toContainText("Forgotten: 9 days old, 3 files never committed", SOON);
  await expect(frame.row("fix/login-bug")).toContainText("Already in main. Safe to delete.");
  await expect(view.t3.entry("branches")).toContainText("2");
  const told = shop.heard.find(({ title }) => title === "Dark mode")!;
  expect([fs.realpathSync(told.folder!), told.projectFolder, told.parent]).toEqual([fs.realpathSync(shop.trees.dark!), shop.folder, null]);
  for (const name of ["checkout", "old-search", "fix/login-bug"]) await frame.row(name).locator(".text").click();
  await expect(frame.row("old-search").getByText("src/words.ts")).toBeVisible();
  await expect(frame.locator("body")).not.toContainText("[object");
  expect(await frame.locator("html").evaluate((html) => html.scrollWidth - html.clientWidth)).toBe(0);
  await frame.row("checkout").getByRole("button", { name: "Checkout", exact: true }).click();
  await expect.poll(() => decodeURIComponent(view.page.url())).toContain(shop.threads.checkout);
});

test("what an agent does shows by itself", async ({ shop, view }) => {
  const frame = await panel(view);
  await expect(frame.row("dark-mode")).toContainText("2 commits");
  shop.repo.commit("Darker", { "src/dark.ts": "export {};\n" }, { at: shop.trees.dark! });
  await expect(frame.row("dark-mode")).toContainText("3 commits", SOON);
  shop.repo.branch("<img/src=x/onerror=alert(1)>"); shop.repo.on("<img/src=x/onerror=alert(1)>", "x", { "img.txt": "1\n" });
  await expect(frame.locator("ul")).toContainText(["Onerror=alert(1)>"], SOON);
  await frame.locator('[data-row^="<img"] .text').click();
  await expect(frame.locator("code", { hasText: "<img/src=x/onerror=alert(1)>" })).toBeVisible();
  await expect(frame.locator("img")).toHaveCount(0);
  shop.repo.git(["branch", "-D", "<img/src=x/onerror=alert(1)>"]);
  await expect(frame.locator('[data-row^="<img"]')).toHaveCount(0, SOON);
});

test("the agents hear what the reader wrote, and only those who are ticked", async ({ shop, view }) => {
  const frame = await panel(view), said = async (branch: string) => shop.ask("thread", "show", shop.threads[branch]!, "--json");
  await frame.press("Tell agents");
  const text = frame.getByRole("textbox", { name: "Message" });
  await expect(text).toHaveValue(/(Checkout and Dark mode|Dark mode and Checkout) will collide.*src\/settings\.tsx/s);
  await expect(text).toHaveValue(/\[Dark mode\]\(t3-thread:\/\//);
  await frame.press("Cancel");
  expect(await said("checkout")).not.toContain("collide");
  await frame.press("Tell agents");
  await text.fill("Checkout goes first, please.");
  await frame.getByRole("checkbox", { name: "Dark mode" }).uncheck();
  await frame.press("Send");
  await expect(frame.getByText("Sent to Checkout.")).toBeVisible(SOON);
  await expect.poll(() => said("checkout"), SOON).toContain("Checkout goes first, please.");
  expect(await said("dark-mode")).not.toContain("Checkout goes first");
});

test("a plugin sends nothing by itself", async ({ shop, view }) => {
  // A press counts for 5 seconds, and so does every look Playwright takes into the page. So the page tries while nobody looks.
  shop.desk.write("eager", "index.html", `<script src="@page.js"></script><p id="out">…</p><script type="module">setTimeout(() => t3.threads.send(t3.thread, "by itself").then(() => { out.textContent = "sent"; }, (error) => { out.textContent = error.message; }), 9000);</script>`);
  shop.desk.write("eager", "plugin.json", JSON.stringify({ api: 1, title: "Eager", icon: "!", version: "1", places: { top: "index.html" }, uses: ["send-messages"] }));
  await view.show("dark-mode");
  await new Promise((resolve) => setTimeout(resolve, 11_000));
  await expect(view.t3.frame("top", "eager").locator("#out")).toHaveText("A message goes out only after the reader pressed something", SOON);
  expect(await shop.ask("thread", "show", shop.threads["dark-mode"]!, "--json")).not.toContain("by itself");
  fs.rmSync(path.join(shop.desk.own, "eager"), { recursive: true });
});

test("another branch to compare with is remembered", async ({ shop, view }) => {
  shop.repo.git(["branch", "next", "checkout"]);
  const frame = await panel(view), trunk = frame.getByRole("combobox", { name: "Compare with this branch" });
  await trunk.selectOption("next", SOON);
  await expect(frame.row("checkout")).toContainText("Already in next", SOON);
  await view.page.reload();
  await expect(frame.row("checkout")).toContainText("Already in next", SOON);
  await trunk.selectOption("main");
  await expect(frame.row("checkout")).toContainText("not in main yet", SOON);
  shop.repo.git(["branch", "-D", "next"]);
});

test("delete asks, says what goes, refuses what changed meanwhile, and tells the way back", async ({ shop, view }) => {
  const frame = await panel(view), folder = shop.trees.login!, note = path.join(folder, "late.txt");
  await frame.press("Delete");
  const dialog = frame.getByRole("dialog");
  for (const word of ["Delete Login bug?", "fix/login-bug", "notes.local", "the thread stays"]) await expect(dialog).toContainText(word, SOON);
  await frame.press("Cancel");
  expect(fs.existsSync(folder)).toBe(true);

  await frame.press("Delete");
  await expect(dialog).toContainText("notes.local", SOON);
  fs.writeFileSync(note, "an agent went on\n");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(frame.locator("#note")).toContainText("Login bug stays. It has files that were never committed.", SOON);
  expect(fs.readFileSync(note, "utf8")).toBe("an agent went on\n");
  fs.rmSync(note);

  await frame.press("Look again");
  await frame.press("Delete");
  await expect(dialog).toContainText("notes.local", SOON);
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(frame.locator("#note")).toContainText(/Deleted Login bug\..*git branch fix\/login-bug [0-9a-f]{12}/s, SOON);
  await expect(frame.row("fix/login-bug")).toHaveCount(0);
  expect(fs.existsSync(folder)).toBe(false);
  expect(shop.repo.git(["branch", "--list", "--format=%(refname:short)"]).split("\n").sort()).toEqual(["checkout", "dark-mode", "main", "old-search"]);
});
