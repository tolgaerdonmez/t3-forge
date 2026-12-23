/** An agent writes, edits, breaks and repairs plugins while T3 Code is open. */
import fs from "node:fs";
import { expect, test } from "../support/desk.ts";

const manifest = (title: string) => JSON.stringify({ api: 1, title, icon: "✎", version: "0.1.0", places: { panel: "index.html" }, server: "server.js" });
const page_ = (title: string) => `<!doctype html><script src="@page.js"></script><h3>${title}</h3><p id="out"></p><input id="field"><script type="module">document.querySelector("#out").textContent = await t3.call("say");</script>`;
const server = (word: string) => `export default () => ({ say: () => ${JSON.stringify(word)} });`;

test("write, edit, break and repair a plugin without a reload", async ({ t3, desk, page }) => {
  await t3.writingBox().click();
  await page.keyboard.type("half a message");
  const write = (file: string, text: string) => desk.write("notes", file, text), panel = t3.frame("panel", "notes");
  await test.step("a new folder appears", async () => {
    write("server.js", server("one")); write("index.html", page_("Version one")); write("plugin.json", manifest("Notes"));
    await t3.entry("notes").click();
    await expect(panel.locator("#out")).toHaveText("one");
  });
  await test.step("an edit of the page shows, and what was typed in it stays", async () => {
    await panel.locator("#field").fill("typed in the plugin");
    write("index.html", page_("Version two"));
    await expect(panel.locator("h3")).toHaveText("Version two");
    await expect(panel.locator("#field")).toHaveValue("typed in the plugin");
  });
  await test.step("an edit of the server part shows", async () => {
    write("server.js", server("two"));
    await expect(panel.locator("#out")).toHaveText("two");
  });
  await test.step("a new name shows", async () => {
    write("plugin.json", manifest("My notes"));
    await expect(t3.entry("notes")).toHaveAccessibleName("My notes");
  });
  await test.step("a broken server part is named, the rest goes on", async () => {
    write("server.js", "this is not code");
    await expect(t3.entry("notes").locator("[data-plugin-error]")).toBeVisible();
    await expect(t3.entry("notes")).toHaveAccessibleName(/SyntaxError/);
    await expect(t3.entry("inbox")).toContainText("2");
  });
  await test.step("the repair brings it back", async () => {
    write("server.js", server("three"));
    await expect(panel.locator("#out")).toHaveText("three");
    await expect(t3.entry("notes").locator("[data-plugin-error]")).toHaveCount(0);
  });
  await test.step("removing the folder removes it", async () => {
    fs.rmSync(`${desk.own}/notes`, { recursive: true });
    await expect(t3.entry("notes")).toHaveCount(0);
    await expect(page.locator("[data-plugin-panel]")).toHaveCount(0);
  });
  await expect(t3.writingBox()).toContainText("half a message");
  expect(await t3.stillHere()).toBe(true);
});

test("a mistake in a page's code reaches whoever writes it, and the reader sees it where they look", async ({ t3, desk, page }) => {
  await t3.entry("inbox").click();
  const trouble = page.locator("[data-plugin-panel=inbox] [data-plugin-trouble]");
  await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
  await expect(trouble).toHaveCount(0);
  const restore = desk.edit("inbox", "question.js", (code) => code.replace("title.textContent = question", "title.textContent = missing.word"));
  await expect(t3.entry("inbox")).toHaveAccessibleName(/missing is not defined/);
  expect(fs.readFileSync(`${desk.home}/log/inbox.log`, "utf8")).toContain("missing is not defined");
  await expect(trouble).toContainText(/missing is not defined \(question\.js:\d+\)/);
  expect(await t3.copies(trouble.getByRole("button"))).toMatch(/plugin "Inbox" \(inbox\)[^]*missing is not defined[^]*node cli\/main\.ts status --json/);
  restore();
  await expect(trouble).toHaveCount(0);
  await expect(t3.entry("inbox")).not.toHaveAccessibleName(/missing is not defined/);
});

test("a mistake over damaged data goes when the data are whole again", async ({ t3, desk, page }) => {
  desk.data("words", "all.json", [{ word: "one" }, {}]);
  desk.write("words", "server.js", `import fs from "node:fs"; export default ({ dataDir, send, watch }) => { watch(dataDir, () => { try { send("all", JSON.parse(fs.readFileSync(dataDir + "/all.json", "utf8"))); } catch {} }); };`);
  desk.write("words", "index.html", `<!doctype html><script src="@page.js"></script><p id="out"></p><script type="module">t3.on("all", (all) => { out.textContent = all.map(({ word }) => word.toUpperCase()).join(" "); });</script>`);
  desk.write("words", "plugin.json", manifest("Words"));
  await t3.entry("words").click();
  const trouble = page.locator("[data-plugin-panel=words] [data-plugin-trouble]");
  await expect(trouble).toContainText("toUpperCase");
  await expect(t3.entry("words").locator("[data-plugin-error]")).toBeVisible();
  desk.data("words", "all.json", [{ word: "one" }, { word: "two" }]);
  await expect(t3.frame("panel", "words").locator("#out")).toHaveText("ONE TWO");
  await expect(trouble).toHaveCount(0);
  await expect(t3.entry("words").locator("[data-plugin-error]")).toHaveCount(0);
});

test("a plugin that can't run at all says why when its entry is pressed", async ({ t3, desk, page }) => {
  desk.write("half", "plugin.json", JSON.stringify({ api: 1, title: "Half", icon: "x", version: "1" }));
  await t3.entry("half").click();
  const said = page.getByRole("dialog").locator("[data-plugin-trouble=half]");
  await expect(said).toContainText('"places" must name at least one of');
  desk.write("half", "index.html", "<p>whole</p>");
  desk.write("half", "plugin.json", JSON.stringify({ api: 1, title: "Half", icon: "x", version: "1", places: { panel: "index.html" } }));
  await expect(said).toHaveCount(0);
});

test("a server part that dies starts again by itself", async ({ t3, desk }) => {
  await t3.entry("inbox").click();
  desk.edit("inbox", "server.js", (code) => code.replace("\n  return {", "\n  return { die() { process.exit(3); },"));
  const { base } = (await desk.plugin("inbox"))!;
  await expect.poll(async () => (await fetch(`${desk.hubUrl}${base}/@call/die`, { method: "POST" })).text()).toMatch(/stopped: code 3/);
  await expect.poll(async () => (await desk.plugin("inbox"))?.error, { intervals: [20] }).toMatch(/stopped: code 3/);
  await expect.poll(async () => (await desk.plugin("inbox"))?.error).toBeUndefined();
  await expect(t3.frame("panel", "inbox").getByText("Release today or on Monday?")).toBeVisible();
});

test.describe("the plan sample", () => {
  test.use({ plugins: ["plan"] });
  test("an agent rewrites the plan while the reader comments on it", async ({ t3, desk }) => {
    desk.data("plan", "plan.html", '<h2>Trip</h2><p id="hotel">Hotel: by the sea</p>');
    await t3.entry("plan").click();
    const panel = t3.frame("panel", "plan");
    await panel.locator("#hotel").click();
    await panel.getByLabel("Comment").fill("Too loud?");
    desk.data("plan", "plan.html", '<h2>Trip</h2><p id="hotel">Hotel: in the old town</p>');
    await expect(panel.locator("#hotel")).toHaveText("Hotel: in the old town");
    await expect(panel.getByLabel("Comment")).toHaveValue("Too loud?");
    await panel.getByRole("button", { name: "Send" }).click();
    await expect(panel.getByText("“Hotel: in the old town”: Too loud?")).toBeVisible();
    expect(desk.readData("plan", "comments.json")).toMatchObject([{ at: "costs" }, { at: "hotel", text: "Too loud?" }]);
    await expect(t3.entry("plan")).toContainText("2");
  });
});
