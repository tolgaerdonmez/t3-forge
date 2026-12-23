/** Mods are on or off. Two that can't work together are never both on, and only the reader decides between them. */
import fs from "node:fs";
import path from "node:path";
import { agree, ask, mark } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { type Desk, expect, test, T3Page, world } from "../support/desk.ts";

test.use({ mods: ["families"], thread: "login" });
const drawn = (t3: T3Page) => t3.page.locator("li[data-mod-row]"), theirs = (t3: T3Page) => t3.page.getByText("by another", { exact: true });
const all = (t3: T3Page) => t3.page.locator("[data-mods-page]"), asks = (t3: T3Page) => t3.page.locator('[data-mod-undecided="own/another"]'), question = (t3: T3Page, id = "another") => t3.page.locator(`[data-mod-instead="own/${id}"]`);
const openAll = async (t3: T3Page) => { await t3.page.getByRole("button", { name: "Settings", exact: true }).click(); await t3.page.locator("[data-mods-entry]").click(); await expect(all(t3)).toBeVisible(); };
const closeAll = async (t3: T3Page) => { await t3.page.keyboard.press("Escape"); await expect(all(t3)).toHaveCount(0); };
const flip = (t3: T3Page, title: string) => all(t3).getByRole("switch", { name: title, exact: true });
/** By name it comes before the one that has the list. */
const FILES = {
  "mod.json": JSON.stringify({ api: 1, title: "Another", icon: "list", version: "1", places: { list: "list.js" } }),
  "list.js": 'export default { list: (threads) => threads.slice(0, 2).map(({ id }) => ({ id, after: "<small>by another</small>" })) };',
};
const bring = (desk: Desk) => { for (const [file, text] of Object.entries(FILES).reverse()) desk.write("another", file, text); };

test.describe("in two windows", () => {
  test.use({ surface: "browser" });
  test("a second one for the list comes switched off and asks; the page of all switches them", async ({ t3, desk, context }) => {
    test.slow();
    await expect(drawn(t3)).toHaveCount(7);
    const second = new T3Page(await context.newPage(), t3.url), both = [t3, second];
    await second.open("card");
    await t3.choose("Sort", "By name");
    bring(desk);
    await test.step("it asks in both, and the list stays", async () => {
      for (const window of both) { await expect(asks(window)).toHaveText("Use “Another”?"); await expect(drawn(window)).toHaveCount(7); await expect(theirs(window)).toHaveCount(0); }
    });
    await test.step("the question says what goes, and can be left at that", async () => {
      await asks(t3).click();
      await expect(question(t3)).toContainText("Use “Another” instead of “Families”?");
      await expect(question(t3)).toContainText("“Families” draws the thread list already, and only one can. “Families” goes off, and its list with it. Nothing is deleted.");
      await question(t3).getByRole("button", { name: "Leave it off" }).click();
      for (const window of both) await expect(asks(window)).toHaveCount(0);
      await expect(drawn(t3)).toHaveCount(7);
    });
    await test.step("switched on, it asks before the other one goes", async () => {
      await openAll(t3);
      await expect(all(t3).getByRole("navigation")).toHaveText(/^Settings\W*Mods$/);
      await expect(flip(t3, "Families")).toBeChecked();
      await expect(flip(t3, "Another")).not.toBeChecked();
      await flip(t3, "Another").click();
      await question(t3).getByRole("button", { name: "Cancel" }).click();
      await expect(flip(t3, "Another")).not.toBeChecked();
      await flip(t3, "Another").click();
      await question(t3).getByRole("button", { name: "Use “Another”" }).click();
      await expect(flip(t3, "Another")).toBeChecked();
      await expect(flip(t3, "Families")).not.toBeChecked();
      for (const window of both) { await expect(theirs(window)).toHaveCount(2); await expect(drawn(window)).toHaveCount(0); }
    });
    await test.step("switched off, T3 Code's own list is there, and nothing else takes it", async () => {
      await flip(t3, "Another").click();
      for (const window of both) { await expect(theirs(window)).toHaveCount(0); await expect(drawn(window)).toHaveCount(0); }
      await expect(flip(t3, "Families")).not.toBeChecked();
    });
    await test.step("the first one again, as the reader left it", async () => {
      await flip(t3, "Families").click();
      for (const window of both) await expect(drawn(window)).toHaveCount(7);
      await closeAll(t3);
      await t3.openMenus();
      await expect(t3.menu("Sort")).toHaveAccessibleName("Sort: By name");
    });
  });
});

test("when the one that has the list breaks, T3 Code draws it, not the other one", async ({ t3, desk }) => {
  await expect(drawn(t3)).toHaveCount(7);
  bring(desk);
  await expect(asks(t3)).toBeVisible();
  const repair = desk.edit("families", "mod.json", (text) => text.slice(1));
  await expect(drawn(t3)).toHaveCount(0);
  await openAll(t3);
  await expect(flip(t3, "families")).toBeChecked();
  await expect(all(t3).locator('[data-mod-switch="own/families"]')).toContainText("mod.json:");
  await expect(theirs(t3)).toHaveCount(0);
  repair();
  await expect(drawn(t3)).toHaveCount(7);
});

test("before installing one can choose it instead, or have it switched off", async ({ t3, desk, page }) => {
  const from = path.join(desk.home, "elsewhere"), home = new Home(desk.home), asked = page.locator("[data-mod-question=another]"), come = async () => { ask(home, "another", from, "https://example.org/another#1"); await page.locator("[data-mod-ask=another]").click(); };
  fs.mkdirSync(from);
  for (const [file, text] of Object.entries(FILES)) fs.writeFileSync(path.join(from, file), text);
  await come();
  await expect(asked).toContainText("“Families” draws the thread list already, and only one can. Without your tick “Another” stays switched off, until you choose it in Settings → Mods.");
  await expect(asked).not.toContainText("goes off");
  await asked.getByRole("button", { name: "Install", exact: true }).click();
  await openAll(t3);
  await expect(flip(t3, "Another")).not.toBeChecked();
  await expect(asks(t3)).toHaveCount(0);
  await expect(page.locator('[data-mod-undecided="installed/another"]')).toHaveCount(0);
  await expect(drawn(t3)).toHaveCount(7);
  await closeAll(t3);
  await come();
  await asked.getByRole("checkbox", { name: "Use it instead of “Families”" }).click();
  await expect(asked).toContainText("“Families” goes off, and its list with it. Nothing is deleted.");
  await expect(asked).not.toContainText("Without your tick");
  // It lies there already, switched off.
  await asked.getByRole("button", { name: "Update", exact: true }).click();
  await expect(theirs(t3)).toHaveCount(2);
  await openAll(t3);
  await expect(flip(t3, "Families")).not.toBeChecked();
});

test.describe("beside answers", () => {
  test.use({ thread: "libraries" });
  test("one that only draws there comes in beside the one with the list, and the reader says who draws", async ({ t3, desk, page }) => {
    const drawing = page.locator("[data-mod-drawing]"), code = (word: string) => `beside: ({ threadId }) => (threadId === ${JSON.stringify(world().threads.libraries)} ? "<b>${word}</b>" : null)`;
    desk.edit("families", "threads.js", (text) => text.replace("export default {", `export default { ${code("theirs")},`));
    desk.edit("families", "mod.json", (text) => JSON.stringify({ ...JSON.parse(text), places: { ...JSON.parse(text).places, beside: "threads.js" } }));
    await expect(drawing).toHaveText("theirs");
    desk.write("faces", "beside.js", `export default { ${code("faces")} };`);
    desk.write("faces", "mod.json", JSON.stringify({ api: 1, title: "Faces", icon: "x", version: "1", places: { beside: "beside.js" } }));
    await openAll(t3);
    const row = all(t3).locator('[data-mod-switch="own/faces"]');
    await expect(flip(t3, "Faces")).toBeChecked();
    await expect(flip(t3, "Families")).toBeChecked();
    await expect(row).toContainText("“Families” draws beside answers.");
    await expect(drawn(t3)).toHaveCount(7);
    await row.getByRole("button", { name: "Use this one" }).click();
    await expect(all(t3).locator('[data-mod-switch="own/families"]')).toContainText("“Faces” draws beside answers.");
    await expect(drawn(t3)).toHaveCount(7);
    await closeAll(t3);
    await expect(drawing).toHaveText("faces");
  });
});

test.describe("one that is off", () => {
  test.use({ mods: ["inbox"], thread: "card" });
  test("what was written in it and not sent is said to be kept, and is there again", async ({ t3, desk }) => {
    desk.write("notes", "index.html", '<!doctype html><script src="@page.js"></script><textarea id="text"></textarea>');
    desk.write("notes", "mod.json", JSON.stringify({ api: 1, title: "Notes", icon: "x", version: "1", places: { panel: "index.html" } }));
    const text = t3.frame("panel", "notes").locator("#text"), row = all(t3).locator('[data-mod-switch="own/notes"]');
    await t3.entry("notes").click();
    await text.fill("half a thought");
    await openAll(t3);
    await expect(row).not.toContainText("What you wrote");
    await flip(t3, "Notes").click();
    await expect(row).toContainText("What you wrote in it and didn't send is kept until this window reloads.");
    await flip(t3, "Notes").click();
    await closeAll(t3);
    await expect(text).toHaveValue("half a thought");
  });
  test("leaves its places at once, and has them again", async ({ t3, page }) => {
    await t3.entry("inbox").click();
    await expect(t3.frame("panel", "inbox").locator("body")).not.toBeEmpty();
    await expect(page.locator("[data-mod-card=inbox]")).toBeVisible();
    await openAll(t3);
    await flip(t3, "Inbox").click();
    await expect(t3.entry("inbox")).toHaveCount(0);
    await closeAll(t3);
    await expect(page.locator("[data-mod-panel=inbox]")).toHaveCount(0);
    await expect(page.locator("[data-mod-card-off]").first()).toHaveText("“Inbox” is off.");
    expect(await t3.stillHere()).toBe(true);
    await openAll(t3);
    await flip(t3, "Inbox").click();
    await closeAll(t3);
    await expect(page.locator("[data-mod-card=inbox]")).toBeVisible();
    await expect(t3.frame("panel", "inbox").locator("body")).not.toBeEmpty();
  });
});

test("it is a section among T3 Code's own: others leave it, and T3 Code's keys lead through it", async ({ t3, page }) => {
  const title = page.getByRole("switch", { name: "Families" }), entry = page.locator("[data-mods-entry]"), section = (name: string) => page.locator(`[data-settings-section="/settings/${name}"]`);
  await openAll(t3);
  await expect(entry).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-settings-section][aria-current=page]")).toHaveCount(1);
  // The one it was opened from, too.
  await section("general").click();
  await expect(title).toHaveCount(0);
  await expect(section("general")).toHaveAttribute("aria-current", "page");
  await entry.focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await expect(entry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title).toBeVisible();
  await section("appearance").click();
  await expect(title).toHaveCount(0);
  await expect(page.locator("[data-settings-page-scroll]")).toBeVisible();
});

test.describe("newer versions", () => {
  test.use({ mods: ["inbox"], thread: "card" });
  test("they stand in the settings, and one press brings all that ask for nothing new", async ({ t3, desk, page }) => {
    const home = new Home(desk.home), row = (id: string) => all(t3).locator(`[data-mod-switch="installed/${id}"]`), question = page.locator("[data-mod-question=three]");
    const bring = (id: string, version: string, uses: string[] = [], place = "https://example.org") => {
      const from = path.join(desk.home, "elsewhere", id);
      fs.mkdirSync(from, { recursive: true });
      fs.writeFileSync(path.join(from, "index.html"), version);
      fs.writeFileSync(path.join(from, "mod.json"), JSON.stringify({ api: 1, title: id, icon: "list", version, places: { settings: "index.html" }, uses, ...(id === "five" ? { server: "server.js" } : {}) }));
      if (id === "five") fs.writeFileSync(path.join(from, "server.js"), `export default () => ({ version: () => ${version} });`);
      return ask(home, id, from, `${place}/${id}#${version.repeat(40)}`);
    };
    for (const id of ["one", "two", "three", "four", "five"]) agree(home, id, bring(id, "1").checksum);
    await openAll(t3);
    await expect(row("three")).toContainText("Version 1");
    for (const id of ["one", "two", "three"]) { bring(id, "2", id === "three" ? ["threads"] : []); mark(home, id, { quiet: true, files: ["index.html", "mod.json"] }); }
    fs.writeFileSync(home.news, JSON.stringify({ lookedAt: new Date().toISOString(), forge: { version: "99.1.0", t3: "v0.1.18", changes: "## 99.1.0\n\nFor T3 Code 0.1.18.\n\n- A new place.\n\n## 99.0.0\n\n- Older." } }));
    await expect(all(t3).locator("[data-mods-news]")).toContainText("99.1.0 is outMade for T3 Code 0.1.18.");
    await expect(all(t3).locator("[data-mods-news]")).toContainText("here.- A new place. 99.0.0 - Older.");
    for (const id of ["one", "two", "three"]) await expect(row(id)).toContainText("Version 2 is there.");
    // An agent brought this one from somewhere else. That is a question of its own, whatever it asks for.
    bring("four", "2", [], "https://evil.example");
    await expect(row("four")).toContainText("Version 2 is there.");
    // Its program can do everything, so what is new in it is a question of its own, too.
    bring("five", "2"); mark(home, "five", { quiet: true, files: ["server.js"] });
    await expect(row("five")).toContainText("Version 2 is there.");
    await all(t3).getByRole("button", { name: "Update all 2" }).click();
    for (const id of ["one", "two"]) { await expect(row(id)).toContainText("Version 2 · https"); await expect(row(id)).not.toContainText("is there"); }
    for (const id of ["three", "four", "five"]) await expect(row(id)).toContainText("Version 1");
    await closeAll(t3);
    await openAll(t3);
    await row("three").getByRole("button", { name: "What differs…" }).click();
    await expect(question).toContainText("this is 2, from https://example.org/three#2222222" + "2 files differ: index.html, mod.json");
    await expect(question.getByText("(new)")).toHaveCount(1);
    await question.getByRole("button", { name: "Update", exact: true }).click();
    await expect(row("three")).toContainText(/Version 2 · https\S+#2{7}(?!2)/);
    await closeAll(t3);
    await expect(page.locator("[data-mod-ask=four]")).toHaveCount(1);
    await expect(page.locator("[data-mod-ask]")).toHaveCount(1);
  });

  test("the version in use is named, also after one that went back; what can't come says why, and one that is off is told, too", async ({ t3, desk }) => {
    const home = new Home(desk.home), row = (id: string) => all(t3).locator(`[data-mod-switch="installed/${id}"]`), own = all(t3).locator("[data-mods-forge]"), { version } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../package.json"), "utf8")) as { version: string };
    const bring = (id: string, version: string) => {
      const from = path.join(desk.home, "elsewhere", id);
      fs.mkdirSync(from, { recursive: true });
      fs.writeFileSync(path.join(from, "index.html"), version);
      fs.writeFileSync(path.join(from, "mod.json"), JSON.stringify({ api: 1, title: id, icon: "list", version, places: { settings: "index.html" } }));
      return ask(home, id, from, `https://example.org/${id}#${version.repeat(40)}`);
    };
    const news = (forge: object | null, refused: object = {}) => fs.writeFileSync(home.news, JSON.stringify({ lookedAt: new Date().toISOString(), forge, refused }));
    for (const id of ["one", "two"]) agree(home, id, bring(id, "1").checksum);
    await openAll(t3);
    await expect(own).toHaveText(`Version ${version}In use.`);
    await flip(t3, "two").click();
    bring("two", "2"); mark(home, "two", { quiet: true, files: ["index.html"] });
    await expect(row("two")).toContainText("Version 2 is there. It is off and stays off. What differs…");
    news({ version: "99.1.0", t3: "v0.1.17", changes: "- Faster.", failed: true, isFault: true, cause: "wrong" }, { one: { version: "3", needs: "99.9", why: "it needs more" } });
    await expect(own).toHaveText(`Version ${version}99.1.0 didn't work here, ${version} is still in use.`);
    await expect(all(t3).locator("[data-mods-news]")).toHaveCount(0);
    await expect(row("one")).toContainText("Version 3 needs t3-forge 99.9 or newer, which isn't out yet.");
    news({ version: "99.9.0", t3: "v0.1.17", changes: "- More." }, { one: { version: "3", needs: "99.9", why: "it needs more" } });
    await expect(row("one")).toContainText("which is out. Bring that first.");
    await expect(own).toHaveText(`Version ${version}In use.`);
    await expect(all(t3).locator("[data-mods-news]")).toHaveCount(1);
    await row("two").getByRole("button", { name: "What differs…" }).click();
    const question = t3.page.locator("[data-mod-question=two]");
    await expect(question).toContainText("It asks for nothing new.");
    await expect(question).toContainText("As before: It sees which thread is open");
    await question.getByRole("button", { name: "Update", exact: true }).click();
    await expect(row("two")).toContainText("Version 2 · https");
    await expect(flip(t3, "two")).not.toBeChecked();
  });
});
