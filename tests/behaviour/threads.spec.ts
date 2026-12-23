/** What a plugin hears of T3 Code's threads, and what it may write to them. One after the other: they share a server of their own. */
import fs from "node:fs";
import path from "node:path";
import { test as base } from "@playwright/test";
import { type Apart, startApart } from "../support/apart.ts";
import { expect } from "../support/desk.ts";

const test = base.extend<{ view: Awaited<ReturnType<Apart["open"]>> }, { apart: Apart }>({
  apart: [async ({}, use) => { const apart = await startApart(); await use(apart); await apart.close(); }, { scope: "worker", timeout: 180_000 }],
  view: async ({ apart }, use) => { const view = await apart.open(); await use(view); await view.page.context().close(); },
});
test.describe.configure({ mode: "serial", timeout: 60_000 });
const SOON = { timeout: 20_000 };

test("a message goes to the thread it names after a press, and to no other", async ({ apart, view }) => {
  apart.desk.write("writes", "index.html", `<script src="@page.js"></script><button id="go">Go</button><p id="out"></p><script type="module">go.onclick = async () => { const all = await t3.threads.list(); await t3.threads.send(all.find((one) => one.title === "Checkout"), "Checkout goes first, please."); out.textContent = "sent"; };</script>`);
  apart.desk.write("writes", "plugin.json", JSON.stringify({ api: 1, title: "Writes", icon: "!", version: "1", places: { top: "index.html" }, uses: ["threads", "send-messages"] }));
  await view.show("dark-mode");
  const frame = view.t3.frame("top", "writes"), said = (branch: string) => apart.ask("thread", "show", apart.threads[branch]!, "--json");
  await frame.getByRole("button", { name: "Go" }).click(SOON);
  await expect(frame.locator("#out")).toHaveText("sent", SOON);
  await expect.poll(() => said("checkout"), SOON).toContain("Checkout goes first, please.");
  expect(await said("dark-mode")).not.toContain("Checkout goes first");
  fs.rmSync(path.join(apart.desk.own, "writes"), { recursive: true });
});

test("a message sent while something new shows itself goes to the agent, not into its question", async ({ apart, view }) => {
  const id = apart.threads["dark-mode"]!, TEXT = "This one is for you, not for the question";
  apart.desk.data("news", "says.json", { threads: { [id]: { line: "nothing new" } } });
  apart.desk.write("news", "line.html", `<script src="@page.js"></script><p id="heard"></p><script type="module">void t3.writingBox.take({ key: "q", ready: true }, { send: (text) => { heard.textContent += "sent:" + text; } });</script>`);
  apart.desk.write("news", "server.js", 'import fs from "node:fs"; export default ({ dataDir, status, watch }) => { const tell = () => { try { status(JSON.parse(fs.readFileSync(dataDir + "/says.json", "utf8"))); } catch { /* half written */ } }; tell(); watch(dataDir, tell); };');
  apart.desk.write("news", "plugin.json", JSON.stringify({ api: 1, title: "News", icon: "inbox", version: "1", places: { line: "line.html" }, server: "server.js", uses: ["show-itself", "writing-box"] }));
  await view.show("dark-mode");
  await expect(view.page.locator("[data-plugin-line=news]")).toBeVisible(SOON);
  await view.t3.writingBox().click();
  const typing = view.page.keyboard.type(TEXT, { delay: 45 });
  apart.desk.data("news", "says.json", { threads: { [id]: { line: "new", show: { id: "new", seconds: 60 } } } });
  await expect(view.page.locator("[data-plugin-unfolded=news]")).toBeVisible(SOON);
  await typing;
  await view.page.keyboard.press("Enter");
  await expect.poll(() => apart.ask("thread", "show", id, "--json"), SOON).toContain(TEXT);
  await expect(view.t3.frame("unfolded", "news").locator("#heard")).toHaveText("");
  fs.rmSync(path.join(apart.desk.own, "news"), { recursive: true });
});

test("a plugin sends nothing by itself", async ({ apart, view }) => {
  // A press counts for 5 seconds, and so does every look Playwright takes into the page. So the page tries while nobody looks.
  apart.desk.write("eager", "index.html", `<script src="@page.js"></script><p id="out">…</p><script type="module">setTimeout(() => t3.threads.send(t3.thread, "by itself").then(() => { out.textContent = "sent"; }, (error) => { out.textContent = error.message; }), 9000);</script>`);
  apart.desk.write("eager", "plugin.json", JSON.stringify({ api: 1, title: "Eager", icon: "!", version: "1", places: { top: "index.html" }, uses: ["send-messages"] }));
  await view.show("dark-mode");
  await new Promise((resolve) => setTimeout(resolve, 11_000));
  await expect(view.t3.frame("top", "eager").locator("#out")).toHaveText("A message goes out only after the reader pressed something in the plugin", SOON);
  expect(await apart.ask("thread", "show", apart.threads["dark-mode"]!, "--json")).not.toContain("by itself");
  fs.rmSync(path.join(apart.desk.own, "eager"), { recursive: true });
});

test("a thread tells the group T3 Code has it in, with its id and its picture", async ({ apart, view }) => {
  // Here, because a server of its own can have the setting without the other checks.
  // T3 Code's page tells the threads only while a plugin follows them.
  apart.desk.write("follows", "server.js", "export default ({ threads }) => { threads(() => {}); return {}; };");
  apart.desk.write("follows", "index.html", `<script src="@page.js"></script><p>follows</p>`);
  apart.desk.write("follows", "plugin.json", JSON.stringify({ api: 1, title: "Follows", icon: "!", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
  const { page } = view, none = { group: null, groupId: null, groupIcon: null };
  const told = () => { const { group, groupId, groupIcon } = apart.heard.find(({ title }) => title === "Checkout") ?? {}; return { group, groupId, groupIcon }; };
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
  fs.rmSync(path.join(apart.desk.own, "follows"), { recursive: true });
});

test("a plugin that answers the threads with a status hears them once, and again when one changed", async ({ apart, view }) => {
  apart.desk.write("echo", "server.js", "export default ({ threads, status }) => { let heard = 0, last = []; threads((list) => { last = list; status({ count: ++heard }); }); return { heard: () => ({ heard, titles: last.map((thread) => thread.title) }) }; };");
  apart.desk.write("echo", "index.html", `<script src="@page.js"></script><p>echo</p>`);
  apart.desk.write("echo", "plugin.json", JSON.stringify({ api: 1, title: "Echo", icon: "!", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
  await view.show("dark-mode");
  const ask = async () => apart.desk.call("echo", "heard") as Promise<{ heard: number; titles: string[] }>;
  await expect.poll(async () => (await ask()).titles, SOON).toContain("Checkout");
  // Whatever still moves comes to rest first.
  let before = -1;
  await expect.poll(async () => { const { heard } = await ask(), same = heard === before; before = heard; return same; }, { ...SOON, intervals: [2500] }).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 5000));
  expect((await ask()).heard).toBe(before);
  await apart.ask("thread", "start", apart.folder, "Go", "--title", "One more", "--provider", "replay", "--model", "showcase");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("One more");

  // The settings take the sidebar's place, and the reader's choice of a project leaves the others out of it.
  const start = (folder: string, title: string) => apart.ask("thread", "start", folder, "Go", "--title", title, "--provider", "replay", "--model", "showcase");
  const other = path.join(path.dirname(apart.folder), "blog");
  fs.mkdirSync(other); await apart.ask("project", "add", other); await start(other, "First post");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("First post");
  await view.page.goto(new URL("/settings/general", view.page.url()).href);
  await expect(view.page.locator("li[data-thread-item]")).toHaveCount(0);
  await start(apart.folder, "While in the settings");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("While in the settings");
  await view.show("dark-mode");
  await view.page.getByRole("combobox", { name: /projects/i }).first().click();
  await view.page.getByRole("option", { name: /blog/ }).first().click();
  await view.page.keyboard.press("Escape");
  await expect(view.t3.page.locator("li[data-thread-item]", { hasText: "Checkout" })).toHaveCount(0);
  await start(apart.folder, "Out of sight");
  await expect.poll(async () => (await ask()).titles, SOON).toContain("Out of sight");
  expect((await ask()).titles).toEqual(expect.arrayContaining(["First post", "Dark mode"]));
  // Where each agent works.
  const told = apart.heard.find(({ title }) => title === "Dark mode")!;
  expect([fs.realpathSync(told.folder!), told.projectFolder, told.parent]).toEqual([fs.realpathSync(apart.trees["dark-mode"]!), apart.folder, null]);
  fs.rmSync(path.join(apart.desk.own, "echo"), { recursive: true });
});
