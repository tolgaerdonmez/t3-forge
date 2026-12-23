/** What a mod hears of T3 Code's threads, and what it may write to them. One after the other: they share a server of their own. */
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test as base } from "@playwright/test";
import type { Usage } from "../../shared/protocol.ts";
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
  apart.desk.write("writes", "mod.json", JSON.stringify({ api: 1, title: "Writes", icon: "!", version: "1", places: { top: "index.html" }, uses: ["threads", "send-messages"] }));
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
  apart.desk.write("news", "mod.json", JSON.stringify({ api: 1, title: "News", icon: "inbox", version: "1", places: { line: "line.html" }, server: "server.js", uses: ["show-itself", "writing-box"] }));
  await view.show("dark-mode");
  await expect(view.page.locator("[data-mod-line=news]")).toBeVisible(SOON);
  await view.t3.writingBox().click();
  const typing = view.page.keyboard.type(TEXT, { delay: 45 });
  apart.desk.data("news", "says.json", { threads: { [id]: { line: "new", show: { id: "new", seconds: 60 } } } });
  await expect(view.page.locator("[data-mod-unfolded=news]")).toBeVisible(SOON);
  await typing;
  await view.page.keyboard.press("Enter");
  await expect.poll(() => apart.ask("thread", "show", id, "--json"), SOON).toContain(TEXT);
  await expect(view.t3.frame("unfolded", "news").locator("#heard")).toHaveText("");
  fs.rmSync(path.join(apart.desk.own, "news"), { recursive: true });
});

test("a mod sends nothing by itself", async ({ apart, view }) => {
  // A press counts for 5 seconds, and so does every look Playwright takes into the page. So the page tries while nobody looks.
  apart.desk.write("eager", "index.html", `<script src="@page.js"></script><p id="out">…</p><script type="module">setTimeout(() => t3.threads.send(t3.thread, "by itself").then(() => { out.textContent = "sent"; }, (error) => { out.textContent = error.message; }), 9000);</script>`);
  apart.desk.write("eager", "mod.json", JSON.stringify({ api: 1, title: "Eager", icon: "!", version: "1", places: { top: "index.html" }, uses: ["send-messages"] }));
  await view.show("dark-mode");
  await new Promise((resolve) => setTimeout(resolve, 11_000));
  await expect(view.t3.frame("top", "eager").locator("#out")).toHaveText("A message goes out only after the reader pressed something in the mod", SOON);
  expect(await apart.ask("thread", "show", apart.threads["dark-mode"]!, "--json")).not.toContain("by itself");
  fs.rmSync(path.join(apart.desk.own, "eager"), { recursive: true });
});

test("a thread tells the group T3 Code has it in, with its id and its picture", async ({ apart, view }) => {
  // Here, because a server of its own can have the setting without the other checks.
  // T3 Code's page tells the threads only while a mod follows them.
  apart.desk.write("follows", "server.js", "export default ({ threads }) => { threads(() => {}); return {}; };");
  apart.desk.write("follows", "index.html", `<script src="@page.js"></script><p>follows</p>`);
  apart.desk.write("follows", "mod.json", JSON.stringify({ api: 1, title: "Follows", icon: "!", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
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

test("a mod that answers the threads with a status hears them once, and again when one changed", async ({ apart, view }) => {
  apart.desk.write("echo", "server.js", "export default ({ threads, status }) => { let heard = 0, last = []; threads((list) => { last = list; status({ count: ++heard }); }); return { heard: () => ({ heard, titles: last.map((thread) => thread.title) }) }; };");
  apart.desk.write("echo", "index.html", `<script src="@page.js"></script><p>echo</p>`);
  apart.desk.write("echo", "mod.json", JSON.stringify({ api: 1, title: "Echo", icon: "!", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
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

/** A hub of accounts, which T3 Code can read limits from: two of one service, one of another. */
async function accounts() {
  const seconds = (hours: number) => Math.round(Date.now() / 1000 + hours * 3600), used: Record<string, number> = { a: 40, b: 20 };
  const codex = (id: string) => ({ plan_type: "pro", rate_limit: { primary_window: { used_percent: used[id], reset_at: seconds(2), limit_window_seconds: 18_000 }, secondary_window: { used_percent: used[id]! / 2, reset_at: seconds(90), limit_window_seconds: 604_800 } } });
  const claude = { five_hour: { utilization: 91, resets_at: new Date(Date.now() + 3_600_000).toISOString() }, seven_day: { utilization: 73, resets_at: null } };
  const files = ["a", "b", "c"].map((id) => ({ id: `${id}.json`, auth_index: id, provider: id === "c" ? "claude" : "codex", email: `${id}.secret@example.org` }));
  let asked = 0;
  const server = http.createServer(async (request, response) => {
    let body = ""; for await (const chunk of request) body += String(chunk);
    const { auth_index: id = "", url = "" } = JSON.parse(body || "{}") as { auth_index?: string; url?: string };
    if (url.endsWith("/usage")) asked++;
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(request.url!.endsWith("/auth-files") ? { files } : request.url!.includes("/models") ? { models: [] } : url.endsWith("credits") ? { status_code: 200, body: '{"credits":[]}' } : { status_code: 200, body: JSON.stringify(id === "c" ? claude : codex(id)) }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked: () => asked, close: () => server.close() };
}

test("a mod with the right hears what T3 Code's own page knows of costs and limits, and whose they are is not in it", async ({ apart, view }) => {
  const hub = await accounts(), settings = path.join(apart.home, "t3/userdata/settings.json"), HOUR = 3_600_000;
  // What an agent leaves behind: one answer of today, one of three days ago, one too old for the week.
  const answer = (hours: number, id: string, cached: number) => JSON.stringify({ type: "assistant", timestamp: new Date(Date.now() - hours * HOUR).toISOString(), sessionId: "s1", requestId: id, message: { id, model: "secret-model", usage: { input_tokens: 1_000_000, cache_read_input_tokens: cached, output_tokens: 500_000 } } });
  fs.mkdirSync(path.join(apart.home, "home/.claude/projects/secret-project"), { recursive: true });
  fs.writeFileSync(path.join(apart.home, "home/.claude/projects/secret-project/s1.jsonl"), `${[answer(0, "m1", 8_000_000), answer(72, "m2", 0), answer(24 * 20, "m3", 0)].join("\n")}\n`);
  const before = JSON.parse(fs.readFileSync(settings, "utf8")) as { providerInstances: object };
  fs.writeFileSync(settings, JSON.stringify({ ...before, providerInstances: { ...before.providerInstances, claudeAgent: { driver: "claudeAgent", enabled: true, usageAccess: "allowed" }, codex: { driver: "codex", enabled: true, usageAccess: "denied" } },
    usageLimitSources: { h: { kind: "cliproxy", label: "Secret hub", url: hub.url, managementKey: "k", enabled: true } },
    usagePriceOverrides: { "secret-model": { inputCostPerMillionTokens: 1, outputCostPerMillionTokens: 2, cacheReadCostPerMillionTokens: 0.1 } } }));
  await expect.poll(hub.asked, SOON).toBeGreaterThanOrEqual(3);

  const page = `<script src="@page.js"></script><button id="ask">Ask</button><pre id="out"></pre><script type="module">ask.onclick = async () => { out.textContent = ""; out.textContent = await t3.usage().then(JSON.stringify, (error) => "refused: " + error.message); };</script>`;
  const manifest = (uses: string[]) => JSON.stringify({ api: 1, title: "Costs", icon: "$", version: "1", places: { top: "index.html" }, uses });
  for (const id of ["costs", "costs-two", "no-right"]) { apart.desk.write(id, "index.html", page); apart.desk.write(id, "mod.json", manifest(id === "no-right" ? [] : ["usage"])); }
  // What T3 Code's page asks its server for: costs, and the services for their limits. The second it does by itself, too, when it opens.
  const reads: string[] = [], refreshes: string[] = [];
  const count = (message: string | Buffer) => { for (const [name] of String(message).matchAll(/server\.(getUsageSummary|refresh\w+)/g)) (name.endsWith("Summary") ? reads : refreshes).push(name); };
  // A computer that answers slowly: what its server says waits.
  let held: (() => void)[] | null = null;
  await view.page.routeWebSocket(/\/ws/, (page) => { const server = page.connectToServer(); server.onMessage((message) => { if (held) held.push(() => page.send(message)); else page.send(message); }); page.onMessage((message) => { count(message); server.send(message); }); });
  await view.show("checkout");
  const ask = async (id: string) => { const frame = view.t3.frame("top", id), out = frame.locator("#out"); await frame.getByRole("button", { name: "Ask" }).click(SOON); await expect(out).not.toBeEmpty(SOON); return (await out.textContent())!; };
  expect(await ask("no-right")).toMatch(/^refused: "usage" needs "usage"/);
  expect(reads).toEqual([]);

  const refreshed = [...refreshes], said = await ask("costs-two"), usage = JSON.parse(said) as Usage;
  expect(usage.today).toEqual({ costUsd: expect.closeTo(2.8), tokens: 9_500_000, inputTokens: 9_000_000, cachedTokens: 8_000_000, cacheSavedUsd: expect.closeTo(7.2), isPartial: false, services: [{ service: "claudeAgent", name: "Claude Code", costUsd: expect.closeTo(2.8), tokens: 9_500_000 }] });
  expect(usage.week).toMatchObject({ costUsd: expect.closeTo(4.8), tokens: 11_000_000 });
  const limits = Object.fromEntries(usage.limits.map(({ service, windows }) => [service, windows.map(({ kind, usedPercent, minutes }) => [kind, usedPercent, minutes])]));
  expect(limits).toEqual({ codex: [["session", 30, 300], ["weekly", 15, 10_080]], claudeAgent: [["session", 91, 300], ["weekly", 73, 10_080]] });
  const session = usage.limits.find(({ service }) => service === "codex")!.windows[0]!;
  expect(Math.abs(Date.parse(session.resetsAt!) - Date.now() - 2 * HOUR)).toBeLessThan(120_000);
  // Nothing in it says whose they are.
  for (const secret of ["secret", "example.org", "Secret hub", "Pro", "Demo", "shop", apart.home, "s1"]) expect(said).not.toContain(secret);

  // One read serves every mod for a while, and a window nobody sees makes none.
  const once = reads.length, later = (minutes: number, visible: boolean) => view.page.evaluate(([ms, state]) => { const now = (window as any).realNow ??= Date.now; Date.now = () => now() + ms; Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state }); }, [minutes * 60_000, visible ? "visible" : "hidden"] as const);
  for (const id of ["costs", "costs-two", "costs"]) expect(JSON.parse(await ask(id))).toEqual(usage);
  expect(refreshes).toEqual(refreshed);
  // T3 Code itself would read again after two minutes.
  await later(2.5, true);
  await ask("costs");
  expect(reads.length).toBe(once);
  await later(4, false);
  expect(JSON.parse(await ask("costs"))).toMatchObject({ today: usage.today, week: usage.week });
  expect(reads.length).toBe(once);
  await later(4, true);
  await ask("costs");
  expect(reads.length).toBeGreaterThan(once);

  // The next read is late: the last numbers come, and what was on its way serves the next question.
  held = [];
  await later(8, true);
  const asked = reads.length;
  expect(JSON.parse(await ask("costs"))).toMatchObject({ today: usage.today, week: usage.week });
  expect(reads.length).toBe(asked + 1);
  for (const send of held.splice(0)) send();
  held = null;
  await later(9, true);
  expect(JSON.parse(await ask("costs-two"))).toMatchObject({ today: usage.today, week: usage.week });
  expect(reads.length).toBe(asked + 1);

  // T3 Code's own page, of the same seven days.
  await view.page.evaluate(() => localStorage.setItem("t3code:usage-page-preferences:v1", JSON.stringify({ metric: "cost", windowDays: 7 })));
  await view.page.goto(new URL("/usage", view.page.url()).href);
  await expect(view.page.getByRole("dialog", { name: "Usage" }).getByText("$4.80").first()).toBeVisible(SOON);
  fs.writeFileSync(settings, JSON.stringify(before));
  hub.close();
  for (const id of ["costs", "costs-two", "no-right"]) fs.rmSync(path.join(apart.desk.own, id), { recursive: true });
});
