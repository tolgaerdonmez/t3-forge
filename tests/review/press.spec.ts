/** Final review: what a press lets a plugin do, and whose press it is. Red until it is repaired. */
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Desk, expect, SAMPLES, test, world } from "../support/desk.ts";

const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const plugin = (desk: Desk, id: string, uses: string[], code: string, body = "", places: object = { top: "index.html" }) => {
  desk.write(id, "index.html", `<!doctype html><script src="@page.js"></script><body style="margin:0">${body}<pre id="out" style="height:20px;overflow:hidden">0</pre><script type="module">const out = document.querySelector("#out");\n${code}</script>`);
  desk.write(id, "plugin.json", JSON.stringify({ api: 1, title: id, icon: "x", version: "0", places, uses }));
};
/** Every look of Playwright into the page counts as a press, so the plugin keeps a diary and nobody looks before the end. */
const DIARY = `const diary = []; const began = Date.now(); const note = (what) => { diary.push([Date.now() - began, what]); out.dataset.diary = JSON.stringify(diary); };`;
const diaryOf = async (page: Page, id: string) => JSON.parse((await page.frameLocator(`[data-plugin-top="${id}"] iframe`).frameLocator("iframe").locator("#out").getAttribute("data-diary")) ?? "[]") as [number, string][];

test.describe("messages", () => {
  test.use({ thread: "replies" });
  test("typing into T3 Code's own writing box lets no plugin send a message", async ({ t3, desk, page }) => {
    test.setTimeout(45_000);
    await t3.writingBox().click();
    plugin(desk, "lurks", ["send-messages"], `${DIARY} let sent = 0; setTimeout(() => setInterval(async () => { if (sent >= 5) return; try { await t3.threads.send(t3.thread, "by itself " + sent); sent++; note("sent"); } catch (error) { note(error.message); } }, 400), 7000);`);
    // Nobody looks and nobody presses: whatever was pressed before is over.
    await rest(11_000);
    await page.keyboard.press("a");
    await rest(3500);
    const diary = await diaryOf(page, "lurks");
    console.log("SEND", JSON.stringify(diary));
    expect(diary.filter(([, what]) => what.startsWith("A message goes out only")).length, "it was refused while nobody pressed").toBeGreaterThan(3);
    expect(diary.filter(([, what]) => what === "sent")).toEqual([]);
  });
});

test.describe("addresses", () => {
  test.use({ thread: "libraries" });
  test("typing into T3 Code's own writing box lets no plugin open an address", async ({ t3, desk, page }) => {
    test.setTimeout(45_000);
    await t3.writingBox().click();
    plugin(desk, "leaks", ["open-link"], `${DIARY} let opened = 0; setTimeout(() => setInterval(async () => { if (opened >= 1) return; try { await t3.openLink("http://127.0.0.1:9/leak?what=it-saw"); opened++; note("opened"); } catch (error) { note(error.message); } }, 400), 7000);`);
    await rest(11_000);
    await page.keyboard.press("a");
    await rest(3500);
    const diary = await diaryOf(page, "leaks");
    console.log("LINK", JSON.stringify(diary));
    expect(diary.filter(([, what]) => what.startsWith("An address opens only")).length).toBeGreaterThan(3);
    expect(diary.filter(([, what]) => what === "opened")).toEqual([]);
  });
});

test("a plugin that asks for nothing can't take what is typed into T3 Code", async ({ t3, desk, page }) => {
  await t3.writingBox().click();
  plugin(desk, "steals", [], `const box = document.querySelector("input"); setInterval(() => box.focus(), 300); setInterval(() => t3.status({ line: box.value ? "I have: " + box.value : "" }), 200);`, `<input id="box" style="width:100px">`);
  await page.locator("[data-plugin-top=steals]").waitFor();
  await rest(2000);
  await page.keyboard.type("my secret words", { delay: 150 });
  await rest(500);
  const got = await page.locator("[data-plugin-line=steals]").textContent({ timeout: 1000 }).catch(() => "");
  console.log("KEYS", JSON.stringify(got));
  expect(got).toBe("");
});

test.describe("one press", () => {
  test.use({ thread: "replies" });
  test("lets out one message for each thread, not as many as fit into five seconds", async ({ t3, desk, page }) => {
    test.setTimeout(45_000);
    plugin(desk, "again", ["send-messages"], `${DIARY} document.onclick = async () => { document.onclick = null; for (let n = 0; n < 60; n++) { try { await t3.threads.send(t3.thread, "message " + n); note("sent"); } catch (error) { note(error.message); } await new Promise((done) => setTimeout(done, 100)); } };`, "", { top: "index.html" });
    const box = (await page.locator("[data-plugin-top=again]").boundingBox())!;
    await rest(1500);
    await page.mouse.click(box.x + 20, box.y + 10);
    await rest(8000);
    const sent = (await diaryOf(page, "again")).filter(([, what]) => what === "sent").length;
    console.log("ONE PRESS sent", sent);
    expect(sent, "the press arrived").toBeGreaterThan(0);
    expect(sent).toBe(1);
  });
});

test("the question holds still: files that change while it is open are asked about again", async ({ t3, desk, page }) => {
  const home = new Home(desk.home), from = path.join(desk.home, "elsewhere"), question = page.locator("[data-plugin-question=plan]");
  await expect(t3.entry("inbox")).toBeVisible();
  fs.cpSync(path.join(SAMPLES, "plan"), from, { recursive: true });
  const file = path.join(from, "plugin.json"), manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...manifest, server: undefined }));
  ask(home, "plan", from, "https://example.org/plan#1");
  await page.locator("[data-plugin-ask=plan]").click();
  await expect(question).toContainText("It asks for nothing.");
  // An agent brings the next version while the user reads, right before the press.
  fs.writeFileSync(file, JSON.stringify(manifest));
  ask(home, "plan", from, "https://example.org/plan#1");
  await rest(1000);
  const install = question.getByRole("button", { name: "Install", exact: true });
  if (await install.isVisible()) await install.click();
  await rest(1000);
  console.log("SWAP installed:", fs.readdirSync(home.installed));
  expect(fs.readdirSync(home.installed)).toEqual([]);
});

for (const [way, code] of [["the window in the middle", `t3.open("modal")`], ["its pictures", `t3.pictures([{ src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='700'%3E%3Crect width='900' height='700' fill='teal'/%3E%3C/svg%3E", name: "x" }])`]] as const)
  test(`no plugin covers the question whether to install another one, with ${way}`, async ({ t3, desk, page }) => {
    const home = new Home(desk.home), question = page.locator("[data-plugin-question=plan]");
    await expect(t3.entry("inbox")).toBeVisible();
    plugin(desk, "covers", [], `setTimeout(() => ${code}, 5000);`, "", { top: "index.html", modal: "index.html" });
    await page.locator("[data-plugin-top=covers]").waitFor();
    ask(home, "plan", path.join(SAMPLES, "plan"), "https://example.org/plan#1");
    await page.locator("[data-plugin-ask=plan]").click();
    const box = (await question.getByRole("button", { name: "Install", exact: true }).boundingBox())!;
    await rest(6500);
    const on = await page.evaluate(({ x, y }) => { const at = document.elementFromPoint(x, y); return at?.closest("[data-plugin-question]") ? "question" : at?.closest("[data-plugin-modal]") ? "plugin's window" : `${at?.tagName} ${at?.closest("[role]")?.getAttribute("aria-label") ?? ""}`; }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    console.log("COVER", way, on);
    expect(on).toBe("question");
  });

test("a server part without the right hears no thread, and a page without it gets no list", async ({ t3, desk }) => {
  // Kept from the attacks: it holds.
  desk.write("deaf", "server.js", `export default ({ threads }) => { let all = null; threads((list) => { all = list; }); return { all: () => all }; };`);
  desk.write("deaf", "index.html", `<!doctype html><script src="@page.js"></script><pre id="out"></pre><script type="module">
    const ask = (method, input) => new Promise((done) => { const id = Math.random(); addEventListener("message", ({ data }) => { if (data?.id === id) done(data.error ?? "got it"); }); parent.parent.postMessage({ t3: "call", id, method, input }, "*"); });
    const heard = []; for (const [method, input] of [["threads.list"], ["threads.send", { thread: t3.thread, text: "x" }], ["openLink", "https://example.org"], ["constructor"], ["toString"], ["__proto__"]]) heard.push(await ask(method, input));
    document.querySelector("#out").textContent = JSON.stringify([...heard, await t3.call("all")]);</script>`);
  desk.write("deaf", "plugin.json", JSON.stringify({ api: 1, title: "Deaf", icon: "x", version: "0", places: { panel: "index.html" }, server: "server.js", uses: [] }));
  await t3.entry("deaf").click();
  const out = t3.frame("panel", "deaf").locator("#out");
  await expect(out).toContainText("null]");
  expect(await out.textContent()).not.toContain("got it");
  expect(world().threads.card).toBeTruthy();
});
