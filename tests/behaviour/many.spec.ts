/** Many plugins at once. A browser gives an address six connections: whatever keeps one takes it from the next press. */
import type { Page } from "@playwright/test";
import { expect, test } from "../support/desk.ts";

const IDS = ["inbox", "two", "three", "four", "five", "six", "seven"];
/** They all use the same words, so one that hears another's shows it. */
const SERVER = (id: string) => `export default ({ send, status }) => { let n = 0; send("who", ${JSON.stringify(id)}); send("n", n); ${id === "inbox" ? 'status({ line: "Something waits", action: "Unfold" });' : ""} return { more: () => send("n", ++n), press: () => "taken" }; };`;
const PAGE = `<!doctype html><script src="@page.js"></script><b id="who"></b> <b id="n"></b> <button>Press</button> <b id="out"></b><script type="module">
  t3.on("who", (id) => { who.textContent = id; }); t3.on("n", (value) => { n.textContent = value; });
  document.querySelector("button").onclick = async () => { out.textContent = await t3.call("press"); };</script>`;
const LIST = `let id = "", n = ""; t3.on("who", (value) => { id = value; t3.refresh(); }); t3.on("n", (value) => { n = value; t3.refresh(); });
  export default { list: (threads) => threads.map((thread) => ({ id: thread.id, after: "<b>" + id + " " + n + "</b>" })) };`;

const pages = (page: Page) => page.frames().filter((frame) => frame.url().endsWith("/page.html"));
/** What every open page heard last, by plugin. */
const heard = async (page: Page) => (await Promise.all(pages(page).map((frame) => frame.evaluate(() => [document.querySelector("#who")!.textContent, document.querySelector("#n")!.textContent].join(" ")).then((said) => `${/\/([^/]+)\/page\.html$/.exec(frame.url())![1]} hears ${said}`, () => "gone")))).sort();
/** All of them in the same moment. One that an edit replaces just then is asked again; one that waits is a fault. */
async function press(page: Page): Promise<string[]> {
  const answers = await Promise.all(pages(page).map((frame) => frame.evaluate(() => Promise.race([(window as any).t3.call("press"), new Promise((resolve) => setTimeout(resolve, 3000, "hangs"))]) as Promise<string>).catch(() => "replaced")));
  return answers.includes("replaced") ? press(page) : answers;
}
const LONG = { timeout: 12_000 };

test.use({ plugins: [] });
test("every page hears its own plugin, and every press is answered at once", async ({ t3, desk, front, page }) => {
  test.slow();
  for (const id of IDS) {
    desk.write(id, "server.js", SERVER(id)); desk.write(id, "page.html", PAGE); desk.write(id, "list.js", LIST);
    desk.write(id, "plugin.json", JSON.stringify({ api: 1, title: `Plugin ${id}`, icon: "x", version: "1", server: "server.js", places: { top: "page.html", panel: "page.html", ...(id === "inbox" ? { card: "page.html", line: "page.html", modal: "page.html", list: "list.js" } : {}) } }));
  }
  /** What each server part told last. */
  const told: Record<string, number> = {}, begin = () => { for (const id of IDS) told[id] = 0; };
  begin();
  const works = async (more: string[]) => {
    const all = () => [...IDS, ...IDS, ...more].map((id) => `${id} hears ${id} ${told[id]}`).sort();
    await expect.poll(() => heard(page), LONG).toEqual(all());
    for (const id of IDS) { told[id]!++; await desk.call(id, "more"); }
    await expect.poll(() => heard(page)).toEqual(all());
    await expect(page.locator("li[role=presentation]", { hasText: `inbox ${told.inbox}` }).first()).toBeVisible();
    expect(await press(page)).toEqual(all().map(() => "taken"));
  };
  await test.step("in tabs, a card, a line, the window, the sidebar and the list", async () => {
    for (const id of IDS) await t3.entry(id).click();
    await page.locator("[data-composer-banner-stack]").getByRole("button", { name: "Unfold" }).click();
    await page.getByRole("button", { name: "Open Plugin inbox in a window" }).click();
    await t3.windowStands();
    await works(["inbox", "inbox", "inbox"]);
    const inside = t3.frame("modal", "inbox");
    await inside.getByRole("button", { name: "Press" }).click();
    await expect(inside.locator("#out")).toHaveText("taken");
  });
  await test.step("after the hub was started again", async () => {
    const port = Number(new URL(desk.hubUrl).port);
    await desk.stopHub();
    await expect(t3.entry("two")).toBeDisabled();
    await desk.startHub(front.origins, port);
    begin();
    await works(["inbox", "inbox", "inbox"]);
  });
  await test.step("after an edit of a plugin", async () => {
    desk.edit("two", "server.js", (code) => code.replace("let n = 0", "let n = 100"));
    told.two = 100;
    await works(["inbox", "inbox", "inbox"]);
  });
  await test.step("after a reload", async () => { await page.reload(); await works(["inbox"]); });
});

test.describe("a hub that takes nothing", () => {
  test.use({ plugins: ["inbox"] });
  test("a press says that it wasn't sent, and never works later", async ({ t3, desk, page }) => {
    test.slow();
    const second = t3.frame("card", "inbox").getByRole("button", { name: "Second" }), said = page.locator("[data-plugin-card=inbox] [data-plugin-lost]");
    await expect(second).toBeVisible();
    const goOn = desk.freezeHub();
    try { await second.click(); await expect(said).toHaveText(/^Not sent/, { timeout: 9000 }); } finally { goOn(); }
    await expect.poll(() => desk.plugin("inbox")).toBeTruthy();
    // Whatever still lies in its queue comes before this.
    await page.waitForTimeout(1000);
    expect(desk.readData("inbox", "name.json").answer).toBeUndefined();
    await second.click();
    await expect(said).toHaveCount(0);
    await expect.poll(() => desk.readData("inbox", "name.json").answer).toBe("Second");
  });
});
