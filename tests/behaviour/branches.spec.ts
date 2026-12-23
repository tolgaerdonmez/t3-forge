/** The Branches plugin with T3 Code's own server and worktrees, on an invented project. One after the other: they share it. */
import fs from "node:fs";
import path from "node:path";
import { type Page, test as base } from "@playwright/test";
import { openShop, type Shop } from "../support/shop.ts";
import { expect, type T3Page } from "../support/desk.ts";
import { strange } from "../support/states.ts";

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

for (const colorScheme of ["light", "dark"] as const) test(`unfolded, and with its questions open, everything looks as in T3 Code, ${colorScheme}`, async ({ view }) => {
  await view.page.emulateMedia({ colorScheme });
  const frame = await panel(view);
  for (const name of ["checkout", "old-search"]) await frame.row(name).locator(".text").click();
  expect(await strange(view.page, frame)).toEqual([]);
  await frame.press("Tell agents");
  await expect(frame.locator("dialog")).toBeVisible();
  expect(await strange(view.page, frame)).toEqual([]);
  await frame.press("Cancel");
  await frame.press("Delete");
  await expect(frame.locator("dialog .goes")).toBeVisible();
  expect(await strange(view.page, frame)).toEqual([]);
  await frame.press("Cancel");
});

test("a thread tells the group T3 Code has it in, with its id and its picture", async ({ shop, view }) => {
  // Here, because a server of its own can have the setting without the other checks.
  const { page } = view, none = { group: null, groupId: null, groupIcon: null };
  const told = () => { const { group, groupId, groupIcon } = shop.heard.find(({ title }) => title === "Checkout") ?? {}; return { group, groupId, groupIcon }; };
  const turnGroups = async (isOn: boolean) => {
    await page.goto(new URL("/settings/labs", page.url()).href);
    // T3 Code warns once that these settings aren't finished.
    if (isOn) await page.getByRole("button", { name: "I understand" }).click();
    const choice = page.getByRole("switch", { name: "Thread groups", exact: true });
    await expect(choice).toHaveAttribute("aria-checked", String(!isOn));
    await choice.click();
    await expect(choice).toHaveAttribute("aria-checked", String(isOn));
    await view.show("checkout");
  };
  await view.show("checkout");
  await expect.poll(told, SOON).toEqual(none);
  await turnGroups(true);
  await expect(async () => { await page.locator("[data-sidebar-row]").filter({ hasText: "Checkout" }).first().click({ button: "right" }); await page.getByRole("menuitem", { name: "Organize" }).click({ timeout: 1000 }); await page.getByRole("menuitem", { name: /to group/ }).click({ timeout: 1000 }); }).toPass(SOON);
  await page.getByRole("textbox", { name: "Group name" }).fill("Spring");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect.poll(told, SOON).toEqual({ group: "Spring", groupId: expect.stringMatching(/^[\w-]{8,}$/), groupIcon: null });
  const { groupId } = told();
  await page.getByRole("button", { name: "Group actions for Spring" }).click();
  await page.getByRole("menuitem", { name: "Edit group" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Summer");
  await page.getByRole("group", { name: "Icon color" }).getByRole("button", { name: "Red", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(told, SOON).toEqual({ group: "Summer", groupId, groupIcon: { kind: "lucide", name: expect.any(String), color: "red" } });
  await turnGroups(false);
  await expect.poll(told, SOON).toEqual(none);
});

test("only a thread that will collide has a line, and its button shows where", async ({ view }) => {
  const line = view.page.locator("[data-plugin-line=branches]");
  await view.show("dark-mode");
  await expect(line).toHaveText("Will collide with Checkout: settings.tsx", SOON);
  await view.page.locator("[data-composer-banner-stack]").getByRole("button", { name: "Show" }).click();
  const row = view.t3.frame("panel", "branches").locator('[data-row="dark-mode"]');
  await expect(row.locator(".text")).toHaveAttribute("aria-expanded", "true", SOON);
  await expect(row.getByText("src/settings.tsx").first()).toBeVisible();
  await view.show("old-search");
  await expect(view.t3.entry("branches")).toContainText("2", SOON);
  await expect(line).toHaveCount(0);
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
  await expect(view.t3.frame("top", "eager").locator("#out")).toHaveText("A message goes out only after the reader pressed something in the plugin", SOON);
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

test("a plugin that answers the threads with a status hears them once, and again when one changed", async ({ shop, view }) => {
  shop.desk.write("echo", "server.js", "export default ({ threads, status }) => { let heard = 0, last = []; threads((list) => { last = list; status({ count: ++heard }); }); return { heard: () => ({ heard, titles: last.map((thread) => thread.title) }) }; };");
  shop.desk.write("echo", "index.html", `<script src="@page.js"></script><p>echo</p>`);
  shop.desk.write("echo", "plugin.json", JSON.stringify({ api: 1, title: "Echo", icon: "!", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
  await view.show("dark-mode");
  const ask = async () => shop.desk.call("echo", "heard") as Promise<{ heard: number; titles: string[] }>;
  await expect.poll(async () => (await ask()).titles, SOON).toContain("Checkout");
  // Whatever still moves comes to rest first.
  let before = -1;
  await expect.poll(async () => { const { heard } = await ask(), same = heard === before; before = heard; return same; }, { ...SOON, intervals: [2500] }).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 5000));
  expect((await ask()).heard).toBe(before);
  await shop.ask("thread", "start", shop.folder, "Go", "--title", "One more", "--provider", "replay", "--model", "showcase");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("One more");

  // The settings take the sidebar's place, and the reader's choice of a project leaves the others out of it.
  const start = (folder: string, title: string) => shop.ask("thread", "start", folder, "Go", "--title", title, "--provider", "replay", "--model", "showcase");
  const other = path.join(path.dirname(shop.folder), "blog");
  fs.mkdirSync(other); await shop.ask("project", "add", other); await start(other, "First post");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("First post");
  await view.page.goto(new URL("/settings/general", view.page.url()).href);
  await expect(view.page.locator("li[data-thread-item]")).toHaveCount(0);
  await start(shop.folder, "While in the settings");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("While in the settings");
  await view.show("dark-mode");
  await view.page.getByRole("combobox", { name: /projects/i }).first().click();
  await view.page.getByRole("option", { name: /blog/ }).first().click();
  await view.page.keyboard.press("Escape");
  await expect(view.t3.page.locator("li[data-thread-item]", { hasText: "Checkout" })).toHaveCount(0);
  await start(shop.folder, "Out of sight");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("Out of sight");
  expect((await ask()).titles).toEqual(expect.arrayContaining(["First post", "Dark mode"]));
  fs.rmSync(path.join(shop.desk.own, "echo"), { recursive: true });
});
