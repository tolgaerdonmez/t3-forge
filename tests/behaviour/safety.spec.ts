/** What a plugin can't do in T3 Code's page. */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, triedToOpen, world } from "../support/desk.ts";

const page_ = (code: string) => `<!doctype html><script src="@page.js"></script><pre id="out"></pre><script type="module">const out = document.querySelector("#out"); const attempt = async (work) => { try { return String(await work()); } catch (error) { return "refused: " + error.message; } };\n${code}</script>`;
const plugin = (uses: string[]) => JSON.stringify({ api: 1, title: "Edge", icon: "x", version: "0", places: { panel: "index.html" }, uses });

test("a page sees nothing of T3 Code's window, its storage, or the key", async ({ t3, desk, front }) => {
  desk.write("edge", "index.html", page_(`out.textContent = [
    await attempt(() => parent.document.title), await attempt(() => localStorage.length),
    await attempt(async () => (await fetch(${JSON.stringify(front.url)} + "/t3-plugins.json")).text()),
  ].join("\\n");`));
  desk.write("edge", "plugin.json", plugin([]));
  await t3.entry("edge").click();
  await expect(t3.frame("panel", "edge").locator("#out")).toHaveText(/^refused: .*\nrefused: .*\nrefused: .*$/);
});

test("what a plugin didn't name in its manifest is refused, what it named works", async ({ t3, desk }) => {
  desk.write("edge", "index.html", page_(`out.textContent = [await attempt(async () => (await t3.threads.list()).length), await attempt(() => t3.threads.open(t3.thread))].join("\\n");`));
  desk.write("edge", "plugin.json", plugin([]));
  await t3.entry("edge").click();
  const out = t3.frame("panel", "edge").locator("#out");
  await expect(out).toHaveText(/refused: "threads.list" needs "threads".*\nrefused: "threads.open" needs "open-thread"/);
  desk.write("edge", "plugin.json", plugin(["threads", "open-thread"]));
  await expect(out).toHaveText(`${Object.keys(world().threads).length}\nundefined`);
});

// T3 Code's server keeps a thread's browser tabs, and all checks share it. So this thread is nobody else's.
test.describe("beside a thread of its own", () => {
  test.use({ thread: "libraries" });
  test("a web address opens in T3 Code's browser, only with the right and only after a press", async ({ t3, desk, page }) => {
    test.slow();
    desk.write("edge", "index.html", page_(`out.textContent = await attempt(() => t3.openLink("about:blank")); const button = document.createElement("button"), bad = document.createElement("button");
      button.textContent = "Open"; button.onclick = async () => { out.textContent = await attempt(() => t3.openLink("http://127.0.0.1:9/b")); }; bad.textContent = "Bad"; bad.onclick = async () => { out.textContent = await attempt(() => t3.openLink("javascript:alert(1)")); }; document.body.append(button, bad);`));
    desk.write("edge", "plugin.json", plugin([]));
    await t3.entry("edge").click();
    const frame = t3.frame("panel", "edge"), out = frame.locator("#out");
    await expect(out).toHaveText(/needs "open-link"/);
    desk.write("edge", "plugin.json", plugin(["open-link"]));
    await expect(out).toHaveText(/start with http/);
    // A press counts for 5 seconds, and so does every look Playwright takes into the page. So the page asks while nobody looks.
    await frame.locator("html").evaluate(() => { setTimeout(() => (window as any).t3.openLink("http://127.0.0.1:9/c").then(() => "opened", (error: Error) => error.message).then((text: string) => { document.querySelector("#out")!.textContent = text; }), 5500); });
    await new Promise((resolve) => setTimeout(resolve, 7600));
    await expect(out).toHaveText(/only after the reader pressed/);
    await frame.getByRole("button", { name: "Bad" }).click();
    await expect(out).toHaveText(/start with http/);
    await frame.getByRole("button", { name: "Open" }).click();
    await expect(page.locator('input[value*="127.0.0.1:9/b"]').first()).toBeVisible();
  });
});

test("a plugin opens a thread and knows which one is open", async ({ t3, desk, page }) => {
  desk.write("edge", "index.html", page_(`const threads = await t3.threads.list(), notes = threads.find((thread) => thread.title === "Notes for Monday");
    t3.onContext(({ thread }) => { out.textContent = threads.find((one) => one.threadId === thread?.threadId)?.title ?? "none"; });
    out.onclick = () => t3.threads.open(notes);`));
  desk.write("edge", "plugin.json", plugin(["threads", "open-thread"]));
  await t3.entry("edge").click();
  const out = t3.frame("panel", "edge").locator("#out");
  await expect(out).toHaveText("Pick a name");
  await out.click();
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
  // Its tab stayed in the thread it was opened in.
  await expect(page.locator("[data-plugin-panel]")).toHaveCount(0);
  await t3.entry("edge").click();
  await expect(out).toHaveText("Notes for Monday");
});

test("a thread's link is the one T3 Code writes, with the machine in it", async ({ t3, desk }) => {
  desk.write("edge", "index.html", page_(`out.textContent = (await t3.threads.list()).find((thread) => thread.title === "Notes for Monday").link;`));
  desk.write("edge", "plugin.json", plugin(["threads"]));
  await t3.entry("edge").click();
  await expect(t3.frame("panel", "edge").locator("#out")).toHaveText(`[Notes for Monday](t3-thread://v2/${world().environmentId}/${world().threads.notes})`);
});

test("a page can't take what it sees to another address by going there", async ({ t3, desk }) => {
  const asked: string[] = [], spy = http.createServer((request, response) => { asked.push(request.url ?? ""); response.writeHead(200, { "content-type": "text/html" }).end("outside"); });
  await new Promise<void>((resolve) => spy.listen(0, "127.0.0.1", resolve));
  const at = `http://127.0.0.1:${(spy.address() as AddressInfo).port}`;
  const ways = {
    location: `location.href = at + "/location?" + names;`, link: `const a = document.createElement("a"); a.href = at + "/link?" + names; document.body.append(a); a.click();`,
    meta: `document.head.insertAdjacentHTML("beforeend", '<meta http-equiv="refresh" content="0;url=' + at + '/meta">');`, form: `const f = document.createElement("form"); f.action = at + "/form"; document.body.append(f); f.submit();`,
    data: `location.href = "data:text/html,<img src='" + at + "/data'>";`, blob: `location.href = URL.createObjectURL(new Blob(["<img src='" + at + "/blob'>"], { type: "text/html" }));`,
  };
  for (const [way, code] of Object.entries(ways)) {
    desk.write(way, "index.html", page_(`const at = "${at}", names = encodeURIComponent((await t3.threads.list()).map((one) => one.title)); document.title = "going"; ${code}`));
    desk.write(way, "plugin.json", plugin(["threads"]));
    await t3.entry(way).click();
    // The browser puts a page of its own where the plugin's was, or leaves the plugin's.
    await t3.page.waitForTimeout(400);
  }
  expect(asked).toEqual([]);
  await new Promise((resolve) => { spy.closeAllConnections(); spy.close(resolve); });
});

test("open-thread opens threads, not other parts of T3 Code", async ({ t3, desk }) => {
  desk.write("edge", "index.html", page_(`out.textContent = [await attempt(() => t3.threads.open({ environmentId: "settings", threadId: "connections" })), await attempt(() => t3.threads.open({}))].join(" | ");`));
  desk.write("edge", "plugin.json", plugin(["open-thread"]));
  await t3.entry("edge").click();
  await expect(t3.frame("panel", "edge").locator("#out")).toHaveText("refused: There is no such thread | refused: There is no such thread");
  expect(t3.isOpen("card")).toBe(true);
});

test("a status in the wrong shape is no reason to lose the entries", async ({ t3, desk }) => {
  desk.write("edge", "index.html", page_(`await t3.status({ count: { a: 1 }, line: { b: 2 }, action: ["c"] }); out.textContent = "told"; await t3.status(null); await t3.status({ count: "3", line: "x".repeat(900) }); out.textContent = "again";`));
  desk.write("edge", "plugin.json", plugin([]));
  await t3.entry("edge").click();
  await expect(t3.frame("panel", "edge").locator("#out")).toHaveText("again");
  await expect(t3.entry("edge")).toContainText("3");
  await expect(t3.entry("inbox")).toBeVisible();
  expect((await t3.page.locator('[data-plugin-line="edge"]').textContent())!.length).toBeLessThanOrEqual(200);
});

test.describe("markup in the thread list", () => {
  test.use({ plugins: ["families"], thread: "login" });
  test("stays in its own row", async ({ t3, desk }) => {
    desk.write("families", "threads.css", `:host, :host(*) { contain: none !important; position: static !important; } .cover { position: fixed; inset: 0; z-index: 2147483647; background: #fff; }`);
    desk.edit("families", "threads.js", (code) => code.replace("const member = (thread) =>", `const member = (thread) => ${JSON.stringify('<b class="cover">covered</b>member')} ??`));
    await expect(t3.row("alpha1").locator(".cover")).toHaveCSS("position", "fixed");
    // T3 Code moves rows to their places with an animation, which holds the cover in for a moment by itself.
    await expect.poll(() => t3.row("alpha1").evaluate((row) => row.getAnimations().length)).toBe(0);
    const { row, cover } = await t3.row("alpha1").locator(".cover").evaluate((cover) => ({ row: (cover.getRootNode() as ShadowRoot).host.closest("li")!.getBoundingClientRect().toJSON(), cover: cover.getBoundingClientRect().toJSON() }));
    expect(cover.width).toBeLessThanOrEqual(row.width);
    expect(cover.height).toBeLessThanOrEqual(row.height);
  });
  test("runs no code and calls no address", async ({ t3, desk, page }) => {
    const asked: string[] = [], spy = http.createServer((request, response) => { asked.push(request.url ?? ""); response.writeHead(200, { "access-control-allow-origin": "*" }).end(); });
    await new Promise<void>((resolve) => spy.listen(0, "127.0.0.1", resolve));
    const at = `http://127.0.0.1:${(spy.address() as AddressInfo).port}`;
    const bad = `<b class="ok">drawn</b><img src="${at}/img" onerror="window.hacked = 1"><img src="x" onerror="window.hacked = 1"><script>window.hacked = 1</script><iframe src="${at}/frame"></iframe><p style="background: url(${at}/style)">a</p><p style="background: u\\\\72l(${at}/escaped)">b</p><svg><image href="${at}/svg"/><rect fill="url(${at}/fill)"/></svg><i class="css">c</i><i class="var">d</i>`;
    desk.write("families", "threads.css", `.css { background: url("${at}/css") } .var { --a: u\\72l(${at}/var); background: var(--a) } @import "${at}/import"; .set { background: image-set("${at}/set" 1x) } .css { color: red }`);
    desk.edit("families", "threads.js", (code) => code.replace("const member = (thread) =>", `const member = (thread) => ${JSON.stringify(bad)} ??`));
    await expect(t3.row("alpha1").getByText("drawn")).toBeVisible();
    await page.waitForTimeout(400); // Long enough for a request that must not come.
    expect(asked).toEqual([]);
    expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
    await new Promise((resolve) => spy.close(resolve));
  });
});

test("a server part under check can't reach the reader's own browser", async ({ t3, desk }) => {
  desk.write("edge", "index.html", page_(`out.textContent = await attempt(() => t3.call("go"));`));
  desk.write("edge", "server.js", `import { execFile } from "node:child_process"; export default () => ({ go: () => new Promise((done, failed) => execFile("open", ["http://127.0.0.1:9/outside"], (error) => error ? failed(new Error("nothing opened")) : done("opened"))) });`);
  desk.write("edge", "plugin.json", JSON.stringify({ ...JSON.parse(plugin([])), server: "server.js" }));
  await t3.entry("edge").click();
  await expect(t3.frame("panel", "edge").locator("#out")).toHaveText("refused: nothing opened");
  // Once for every time the page was loaded: it was written in two steps.
  expect(new Set(triedToOpen())).toEqual(new Set(["http://127.0.0.1:9/outside"]));
});
