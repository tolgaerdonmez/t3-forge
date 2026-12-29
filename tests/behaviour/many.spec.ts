/** Many mods at once. A browser gives an address six connections: whatever keeps one takes it from the next press. */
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
/** What every open page heard last, by mod. */
const heard = async (page: Page) => (await Promise.all(pages(page).map((frame) => frame.evaluate(() => [document.querySelector("#who")!.textContent, document.querySelector("#n")!.textContent].join(" ")).then((said) => `${/\/([^/]+)\/page\.html$/.exec(frame.url())![1]} hears ${said}`, () => "gone")))).sort();
/** All of them in the same moment. One that an edit replaces just then is asked again; one that waits is a fault. */
async function press(page: Page): Promise<string[]> {
  const answers = await Promise.all(pages(page).map((frame) => frame.evaluate(() => Promise.race([(window as any).t3.call("press"), new Promise((resolve) => setTimeout(resolve, 3000, "hangs"))]) as Promise<string>).catch(() => "replaced")));
  return answers.includes("replaced") ? press(page) : answers;
}
const LONG = { timeout: 12_000 };

test.use({ mods: [] });
test("every page hears its own mod, and every press is answered at once", async ({ t3, desk, front, page }) => {
  test.slow();
  for (const id of IDS) {
    desk.write(id, "server.js", SERVER(id)); desk.write(id, "page.html", PAGE); desk.write(id, "list.js", LIST);
    desk.write(id, "mod.json", JSON.stringify({ api: 1, title: `Mod ${id}`, icon: "x", version: "1", server: "server.js", places: { top: "page.html", panel: "page.html", ...(id === "inbox" ? { card: "page.html", line: "page.html", modal: "page.html", list: "list.js" } : {}) } }));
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
    await t3.openIn("inbox", "in a window");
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
  await test.step("after an edit of a mod", async () => {
    desk.edit("two", "server.js", (code) => code.replace("let n = 0", "let n = 100"));
    told.two = 100;
    await works(["inbox", "inbox", "inbox"]);
  });
  await test.step("after a reload", async () => { await page.reload(); await works(["inbox"]); });
});

test.describe("a hub that takes nothing", () => {
  test.use({ mods: ["inbox"] });
  test("a press says that it wasn't sent, and never works later", async ({ t3, desk, page }) => {
    test.slow();
    const second = t3.frame("card", "inbox").getByRole("button", { name: "Second" }), said = page.locator("[data-mod-card=inbox] [data-mod-lost]");
    await expect(second).toBeVisible();
    const goOn = desk.freezeHub();
    try { await second.click(); await expect(said).toHaveText(/^Not sent/, { timeout: 9000 }); } finally { goOn(); }
    await expect.poll(() => desk.mod("inbox")).toBeTruthy();
    // Whatever still lies in its queue comes before this.
    await page.waitForTimeout(1000);
    expect(desk.readData("inbox", "name.json").answer).toBeUndefined();
    await second.click();
    await expect(said).toHaveCount(0);
    await expect.poll(() => desk.readData("inbox", "name.json").answer).toBe("Second");
  });
});

test.describe("five that have the same places", () => {
  test.use({ surface: "browser", mods: [], thread: "card" });
  const FIVE = IDS.slice(0, 5);
  test("stand side by side: above the threads, as tabs, lines and cards", async ({ t3, desk, page }, info) => {
    test.slow();
    for (const id of FIVE) {
      desk.write(id, "server.js", `export default ({ status }) => { status({ line: "Line of ${id}" }); };`);
      desk.write(id, "page.html", `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><p style="margin: 0">This is ${id}</p>`);
      desk.write(id, "mod.json", JSON.stringify({ api: 1, title: `Mod ${id}`, icon: "star", version: "1", server: "server.js", places: { top: "page.html", panel: "page.html", line: "page.html", card: "page.html" } }));
    }
    // The sample's message has one card. On its way to the page it gets five; the server all checks share keeps the one.
    const one = String.raw`{\"mod\":\"inbox\",\"input\":{\"id\":\"name\"}}\n` + "```", five = FIVE.map((id) => String.raw`{\"mod\":\"${id}\"}\n` + "```").join(String.raw`\n\n` + "```mod" + String.raw`\n`);
    const origin = await page.evaluate(() => location.origin), address = page.url();
    await page.routeWebSocket(/\/ws/, (socket) => { const server = socket.connectToServer(); server.onMessage((said) => socket.send(typeof said === "string" ? said.replaceAll(one, five) : said)); });
    // T3 Code keeps a thread snapshot in IndexedDB; one from before the route would carry the unrewritten card past the reload.
    await page.goto("about:blank");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "indexeddb" });
    await cdp.detach();
    await page.goto(address);
    const says = (place: "top" | "card" | "panel" | "unfolded", id: string) => expect(t3.frame(place, id).locator("p")).toHaveText(`This is ${id}`);
    for (const id of FIVE) { await says("top", id); await says("card", id); }
    /** One under the other, none over another. */
    const apart = async (what: string) => { const boxes = (await Promise.all(FIVE.map((id) => page.locator(`[data-mod-${what}="${id}"]`).boundingBox()))).map((box) => box!).sort((a, b) => a.y - b.y); for (const [at, box] of boxes.entries()) { expect(box.height).toBeGreaterThan(8); if (at > 0) expect(box.y).toBeGreaterThanOrEqual(boxes[at - 1]!.y + boxes[at - 1]!.height - 1); } };
    await apart("top");
    await apart("card");
    for (const id of FIVE) await t3.entry(id).click();
    await says("panel", "five");
    for (const id of FIVE) { await page.locator("[data-right-panel-tab-list] [data-active-tab]", { hasText: `Mod ${id}` }).click(); await says("panel", id); }
    await page.screenshot({ path: info.outputPath("five.png") });
    await apart("line");
    for (const id of FIVE) {
      const line = page.locator(`[data-mod-line="${id}"]`);
      await line.click();
      await says("unfolded", id);
      await line.click();
      await expect(page.locator("[data-mod-unfolded]")).toHaveCount(0);
    }
    // Their buttons don't fit beside T3 Code's own, so all five are in one line below.
    const places = await Promise.all(FIVE.map(async (id) => (await t3.entry(id).boundingBox())!.y)), own = (await page.getByRole("button", { name: "Settings", exact: true }).boundingBox())!;
    expect(new Set(places).size).toBe(1);
    expect(places[0]).toBeGreaterThanOrEqual(own.y + own.height);
  });
});
