/** The plugin for OpenBot, in T3 Code's page and with a stand-in for OpenBot. Its agents are invented. */
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { PERMISSION, QUESTION, startStandIn, TEAM } from "../../plugins/openbot/sample/stand-in.js";
import { expect, T3Page, test as base, world } from "../support/desk.ts";

type StandIn = Awaited<ReturnType<typeof startStandIn>>;
type Agent = Partial<{ prompts: unknown[]; approvals: unknown[]; browserTakeovers: unknown[]; name: string }>;
const test = base.extend<{ team: Record<string, Agent>; perHour: number; folder: string; openbot: StandIn }>({
  plugins: ["openbot"],
  /** What is special about some of the agents, by name. */
  team: [{}, { option: true }],
  perHour: [30, { option: true }],
  folder: async ({ desk }, use) => use(path.join(desk.home, "data/openbot/stand-in")),
  openbot: async ({ desk, folder, team, perHour }, use) => {
    desk.data("openbot", "settings.json", { folder: "stand-in" });
    const openbot = await startStandIn(folder, { agents: TEAM.map((agent) => ({ ...agent, ...team[agent.name] })), perHour } as never);
    await use(openbot);
    await openbot.close();
  },
});
const agent = "agent-mira";

test("agents stand above the threads, and one opens in the panel or as a page", async ({ openbot, t3, page }) => {
  const tiles = t3.frame("top", "openbot");
  await expect(tiles.getByRole("button")).toHaveText([/Mira/, /Otto/, /Lumi/, /Basil/, /Wren/]);
  await tiles.getByRole("button", { name: "Otto" }).click();
  await expect(t3.frame("panel", "openbot").locator("header")).toContainText("Otto");
  await tiles.getByRole("button", { name: "Wren" }).click({ modifiers: ["ControlOrMeta"] });
  await expect(t3.frame("page", "openbot").locator("header")).toContainText("Wren");
  await expect(page.locator("[data-plugin-line=openbot]")).toHaveCount(0);
  await expect(t3.entry("openbot").locator("[data-plugin-error]")).toHaveCount(0);
  // Looking starts nothing.
  expect(openbot.heard).toEqual([]);
});

test("after a press on a tile the keys write to that agent, and T3 Code's own field keeps them otherwise", async ({ openbot: _openbot, t3, page }) => {
  const tiles = t3.frame("top", "openbot"), field = t3.frame("panel", "openbot").getByRole("textbox");
  for (const [name, text] of [["Otto", "Hello Otto"], ["Wren", "Hello Wren"]] as const) {
    await tiles.getByRole("button", { name }).click();
    await expect(field).toBeFocused();
    await page.keyboard.type(text);
    await expect(field).toHaveValue(text);
  }
  await t3.writingBox().click();
  await page.keyboard.type("mine");
  await expect(t3.writingBox()).toContainText("mine");
  await expect(field).toHaveValue("Hello Wren");
});

test("a message goes to the agent, its work shows, and its answer is new until it is read", async ({ openbot, t3 }) => {
  const tiles = t3.frame("top", "openbot"), panel = t3.frame("panel", "openbot");
  await tiles.getByRole("button", { name: "Mira" }).click();
  await panel.getByRole("textbox").fill("Water the plants");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect.poll(() => openbot.heard).toEqual([{ agent, route: "messages", text: "Water the plants", clientMessageId: expect.any(String) }]);
  await expect(panel.getByRole("textbox")).toHaveValue("");
  openbot.turn(agent, { status: "running" });
  await expect(panel.getByText("Mira is working")).toBeVisible();
  await expect(tiles.getByRole("button", { name: "Mira, working" })).toBeVisible();
  await panel.getByRole("button", { name: "All agents" }).click();
  openbot.turn(agent, { status: "completed", answer: "**Done.** See `water.md`" });
  await expect(tiles.getByRole("button", { name: "Mira, new answer" })).toBeVisible();
  await expect(t3.entry("openbot")).toContainText("1");
  await tiles.getByRole("button", { name: "Mira" }).click();
  await expect(panel.locator(".theirs strong")).toHaveText("Done.");
  await expect(tiles.getByRole("button", { name: "Mira", exact: true })).toBeVisible();
  await expect(t3.entry("openbot")).not.toContainText("1");
});

test.describe("when agents ask", () => {
  test.use({ team: { Otto: { prompts: [QUESTION] }, Lumi: { approvals: [PERMISSION] }, Basil: { browserTakeovers: [{ requestId: "b", requiresOpenBot: true }] } } });
  test("a question and a permission wait for a press, and the press reaches OpenBot", async ({ openbot, t3, page }) => {
    const tiles = t3.frame("top", "openbot"), panel = t3.frame("panel", "openbot"), line = page.locator("[data-plugin-line=openbot]");
    await expect(line).toHaveText("3 OpenBot agents wait for your answer");
    await expect(t3.entry("openbot")).toContainText("3");
    await tiles.getByRole("button", { name: "Otto, waits for you" }).click();
    await expect(panel.getByRole("button", { name: "Answer" })).toBeDisabled();
    await panel.getByRole("button", { name: "Monday" }).click();
    expect(openbot.heard).toEqual([]);
    await panel.getByRole("button", { name: "Answer" }).click();
    await expect(panel.getByText("When should the newsletter go out?")).toHaveCount(0);
    expect(openbot.heard).toEqual([{ agent: "agent-otto", route: "prompts", request: "ask-1", answers: { day: ["Monday"] } }]);
    await tiles.getByRole("button", { name: "Lumi" }).click();
    // Everything it is about can be read before the press.
    for (const fact of [PERMISSION.command, PERMISSION.cwd, PERMISSION.reason]) await expect(panel.getByText(fact)).toBeVisible();
    await panel.getByRole("button", { name: "Decline" }).click();
    await expect(line).toHaveText("Basil waits for your answer");
    expect(openbot.heard.at(-1)).toEqual({ agent: "agent-lumi", route: "approvals", request: "allow-1", decision: "decline" });
    await tiles.getByRole("button", { name: "Basil" }).click();
    await expect(panel.getByText("take over its browser")).toBeVisible();
  });
  test("a question that is gone says so", async ({ openbot, t3 }) => {
    const panel = t3.frame("panel", "openbot");
    await t3.frame("top", "openbot").getByRole("button", { name: "Otto" }).click();
    const answer = panel.getByRole("button", { name: "Answer" });
    await panel.getByRole("button", { name: "Today" }).click();
    await expect(answer).toBeEnabled();
    (openbot.agent("agent-otto") as { prompts: unknown[] }).prompts = [{ ...QUESTION, requestId: "ask-2" }];
    // At once: the plugin looks every few seconds, and would have the new question before the press.
    await answer.dispatchEvent("click");
    await expect.poll(() => openbot.heard.length).toBe(1);
    // The new question takes its place with nothing picked, and has no answer yet.
    await expect(panel.locator(".ask [aria-pressed=true]")).toHaveCount(0);
    await expect(panel.locator(".ask [aria-pressed=false]")).toHaveCount(2);
    await expect(panel.getByRole("button", { name: "Answer" })).toBeDisabled();
    expect((openbot.agent("agent-otto") as { prompts: unknown[] }).prompts).toHaveLength(1);
  });
});

test.describe("what an agent wrote", () => {
  const evil = `<img src=x onerror="document.title='run'"><script>document.title="run"</script>`;
  test.use({ team: { Wren: { name: `${evil}\u202e`, prompts: [{ requestId: "q", requiresOpenBot: false, questions: [{ id: "a", header: evil, question: evil, options: [{ label: evil, description: evil }] }] }] } } });
  test("stays text: nothing in it runs or loads", async ({ openbot, t3, page }) => {
    const asked: string[] = [], spy = http.createServer((request, response) => { asked.push(request.url ?? ""); response.end(); });
    await new Promise<void>((resolve) => spy.listen(0, "127.0.0.1", resolve));
    const at = `http://127.0.0.1:${(spy.address() as AddressInfo).port}`, panel = t3.frame("panel", "openbot");
    await expect(page.locator("[data-plugin-line=openbot]")).toContainText("<img src=x");
    await t3.frame("top", "openbot").getByRole("button", { name: "img" }).click();
    await expect(panel.locator(".ask")).toContainText("<script>");
    await panel.locator("#field textarea").fill("Go");
    await panel.getByRole("button", { name: "Send" }).click();
    await expect.poll(() => openbot.heard.length).toBe(1);
    openbot.turn("agent-wren", { status: "completed", answer: `${evil}\n\n![a cat](${at}/pixel.png)\n\n[a link](${at}/link)\n\n[run](javascript:alert(1))\n\n\`\`\`\n${evil}\n\`\`\`` });
    await expect(panel.locator(".theirs")).toContainText("Picture: a cat");
    for (const frame of [panel, t3.frame("top", "openbot")]) {
      await expect(frame.locator("img, a, body script:not([src='chat.js']):not([type=module])")).toHaveCount(0);
      expect(await frame.locator("html").evaluate(() => document.title)).toBe("");
    }
    expect(asked).toEqual([]);
    expect(await page.title()).not.toBe("run");
    await new Promise((resolve) => { spy.closeAllConnections(); spy.close(resolve); });
  });
});

test("a message whose receipt got lost can be sent again and arrives once", async ({ openbot, t3 }) => {
  const panel = t3.frame("panel", "openbot"), mira = openbot.agent(agent) as { lose?: boolean; deliveries: Map<string, unknown> };
  mira.lose = true;
  await t3.frame("top", "openbot").getByRole("button", { name: "Mira" }).click();
  await panel.getByRole("textbox").fill("Only once");
  await panel.getByRole("textbox").press("Enter");
  await expect(panel.getByText("It may have arrived.")).toBeVisible();
  await panel.getByRole("button", { name: "Send again" }).click();
  await expect(panel.getByText("Waits its turn")).toBeVisible();
  expect(mira.deliveries.size).toBe(1);
});

test.describe("at OpenBot's limit", () => {
  test.use({ perHour: 0 });
  test("a refused message says why", async ({ openbot, t3 }) => {
    await t3.frame("top", "openbot").getByRole("button", { name: "Mira" }).click();
    await t3.frame("panel", "openbot").getByRole("textbox").fill("One more");
    await t3.frame("panel", "openbot").getByRole("button", { name: "Send" }).click();
    await expect(t3.frame("panel", "openbot").getByText("Not sent. This agent got its limit of 0 requests")).toBeVisible();
    expect(openbot.heard).toHaveLength(1);
  });
});

test("a thread named with @ goes as T3 Code's link, and opens from the chat", async ({ openbot, t3 }) => {
  const panel = t3.frame("panel", "openbot"), field = panel.getByRole("textbox");
  await t3.frame("top", "openbot").getByRole("button", { name: "Mira" }).click();
  await field.pressSequentially("Read @notes");
  await expect(panel.getByRole("option")).toHaveCount(2);
  await panel.getByRole("option", { name: "Notes for Monday" }).click();
  await field.pressSequentially("and @login");
  await field.press("Enter");
  await expect(field).toHaveValue("Read @Notes for Monday and @Fix the login page ");
  await field.press("Enter");
  const link = (title: string, name: "notes" | "login") => `[${title}](t3-thread://v2/${world().environmentId}/${world().threads[name]})`;
  await expect.poll(() => openbot.heard.map((one: { text?: string }) => one.text?.trim())).toEqual([`Read ${link("Notes for Monday", "notes")} and ${link("Fix the login page", "login")}`]);
  await panel.getByRole("button", { name: "Notes for Monday" }).click();
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
});

test("OpenBot stops and starts again with another address, and the token stays where OpenBot put it", async ({ openbot, desk, folder, t3 }) => {
  const tiles = t3.frame("top", "openbot"), panel = t3.frame("panel", "openbot");
  await tiles.getByRole("button", { name: "Mira" }).click();
  await panel.getByRole("textbox").fill("Half a message");
  await openbot.close();
  await expect(panel.getByText("OpenBot isn't running")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send" })).toBeDisabled();
  await expect(tiles.getByRole("button", { name: "Mira, not connected" })).toBeVisible();
  const next = await startStandIn(folder, { agents: TEAM } as never);
  try {
    await expect(panel.getByRole("button", { name: "Send" })).toBeEnabled();
    await expect(panel.getByRole("textbox")).toHaveValue("Half a message");
    await panel.getByRole("button", { name: "Send" }).click();
    await expect.poll(() => next.heard.length).toBe(1);
    const shown = (await Promise.all([tiles, panel].map((frame) => frame.locator("html").innerHTML()))).join("");
    const files = fs.readdirSync(desk.home, { recursive: true, encoding: "utf8" }).filter((file) => !file.includes("stand-in") && fs.statSync(path.join(desk.home, file)).isFile());
    for (const { token } of [openbot, next]) for (const text of [shown, ...files.map((file) => fs.readFileSync(path.join(desk.home, file), "utf8"))]) expect(text).not.toContain(token);
  } finally { await next.close(); }
});

test("files that name another computer get no token", async ({ desk, folder, t3, openbot }) => {
  await expect(t3.frame("top", "openbot").getByRole("button", { name: "Mira", exact: true })).toBeVisible();
  fs.writeFileSync(path.join(folder, "url"), "http://example.org:80");
  await t3.frame("top", "openbot").getByRole("button", { name: "Mira" }).click();
  await expect(t3.frame("panel", "openbot").getByText("no address on this computer")).toBeVisible();
  expect(openbot.heard).toEqual([]);
  expect(desk.hubUrl).toBeTruthy();
});

test.describe("on a phone's width", () => {
  test.use({ surface: "browser", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("a tap on an agent opens the page and folds the sidebar away, also for the next agent", async ({ openbot, desk, front, plugins, page }) => {
    desk.add(...plugins);
    await desk.startHub(front.origins);
    front.connect({ hub: desk.hubUrl, key: desk.key });
    const t3 = new T3Page(page, front.url), tiles = t3.frame("top", "openbot"), chat = t3.frame("page", "openbot"), sidebar = page.locator("[data-sidebar=sidebar][data-mobile=true]");
    await page.goto(t3.address("notes"));
    await page.getByRole("button", { name: "Toggle main sidebar" }).tap();
    for (const name of ["Lumi", "Mira"]) {
      await tiles.getByRole("button", { name }).tap();
      await expect(chat.locator("header")).toContainText(name);
      await expect(sidebar).not.toBeInViewport();
      expect(await chat.locator("html").evaluate((html) => html.scrollWidth - html.clientWidth)).toBe(0);
      const toggle = page.getByRole("button", { name: "Toggle main sidebar" }), title = page.locator("[data-plugin-page=openbot] > header > span").first();
      const [button, text] = [(await toggle.boundingBox())!, await title.evaluate((span) => { const range = document.createRange(); range.selectNodeContents(span); return range.getBoundingClientRect().left; })];
      expect(text).toBeGreaterThanOrEqual(button.x + button.width);
      if (name === "Lumi") await toggle.tap();
    }
    expect(openbot.heard).toEqual([]);
  });
});

test("before the first agent it says how to connect", async ({ desk, t3 }) => {
  desk.data("openbot", "chats.json", {});
  desk.edit("openbot", "plugin.json", (text) => text.replace("0.1.0", "0.1.1"));
  desk.edit("openbot", "server.js", (text) => `${text}\n`);
  // After an edit the plugin loads again, and a press meanwhile meets a page that is going.
  await expect(async () => {
    await t3.frame("top", "openbot").getByRole("button", { name: "Connect OpenBot" }).click({ timeout: 1500 });
    await expect(t3.frame("panel", "openbot").getByText("turn on Local scripts")).toBeVisible();
  }).toPass({ timeout: 15_000 });
});
