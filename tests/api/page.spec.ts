/** What a plugin's page can count on while plugin.json says "api": 1. */
import { expect, test } from "../support/stand.ts";

const plugin = (more: object = {}) => JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, server: "server.js", ...more });
const page_ = (code: string, html = "") => `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script>${html}<pre id="out"></pre><script type="module">const out = document.querySelector("#out");\n${code}</script>`;

test("context, input and colors arrive, also when they change", async ({ desk, stand }) => {
  desk.write("one", "index.html", page_(`t3.onContext(({ theme, input }) => { out.textContent = [theme.appearance, input.id, t3.input.id, getComputedStyle(document.documentElement).getPropertyValue("--primary"), t3.api, t3.language].join(" "); });`));
  desk.write("one", "plugin.json", plugin({ server: undefined }));
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText("dark 7 7 rgb(1, 2, 3) 1 en");
  await stand.tell({ t3: "context", value: { theme: { appearance: "light", variables: {} }, input: { id: 8 }, thread: null, language: "de" } });
  await expect(stand.frame.locator("#out")).toHaveText("light 8 8 rgb(1, 2, 3) 1 de");
});

test("call and on reach the server part, and a late page gets the last value", async ({ desk, stand }) => {
  desk.write("one", "server.js", `export default ({ send, status }) => { let sum = 0; send("sum", sum); return { add(n) { if (n < 0) throw new Error("only up"); sum += n; send("sum", sum); status({ count: sum }); return sum; } }; };`);
  desk.write("one", "index.html", page_(`t3.on("sum", (sum) => { out.dataset.sum = sum; }); out.textContent = [await t3.call("add", 2), await t3.call("add", -1).catch((error) => error.message), await t3.call("nothing").catch((error) => error.message)].join(", ");`));
  desk.write("one", "plugin.json", plugin());
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText('2, only up, The server part has no "nothing"');
  await expect(stand.frame.locator("#out")).toHaveAttribute("data-sum", "2");
  await expect.poll(async () => (await desk.plugin("one"))?.status).toEqual({ count: 2 });
});

test("an answer may take longer than the hub has to take a call", async ({ desk, stand }) => {
  desk.write("one", "server.js", `export default () => ({ slow: () => new Promise((resolve) => setTimeout(resolve, 7000, "done")) });`);
  desk.write("one", "index.html", page_(`out.textContent = await t3.call("slow").catch((error) => error.message);`));
  desk.write("one", "plugin.json", plugin());
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText("done", { timeout: 12_000 });
});

test("a page that listens late, again or to nothing gets what it should", async ({ desk, stand }) => {
  desk.write("one", "server.js", `export default ({ send }) => { send("word", "hello"); send("nothing", undefined); send("other", 1); };`);
  desk.write("one", "index.html", page_(`const heard = [], add = (name) => (value) => { heard.push(name + ":" + value); out.textContent = heard.join(" "); };
    const stop = t3.on("word", add("a"));
    setTimeout(() => { stop(); t3.on("word", add("b")); t3.on("nothing", (value = "default") => add("c")(value)); }, 500);`));
  desk.write("one", "plugin.json", plugin());
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText("a:hello b:hello c:default");
});

test("the kit frames what can be pressed, not a box a script gives the keys", async ({ desk, stand }) => {
  const things = ['<main tabindex="-1">box</main>', '<div tabindex="-1" role="dialog">dialog</div>', '<div tabindex="0">own thing</div>', '<div tabindex="-1" role="option">option</div>', '<div tabindex="-1" role="menuitemradio">choice</div>', '<button tabindex="-1">button</button>', '<a tabindex="-1" href="#">link</a>'];
  desk.write("one", "index.html", page_(`out.textContent = [...document.querySelectorAll("[tabindex]")].map((one) => { one.focus(); const { boxShadow, outlineStyle } = getComputedStyle(one); return [one.textContent, one.matches(":focus-visible"), boxShadow !== "none" ? "frame" : outlineStyle !== "none" ? "outline" : "nothing"].join(" "); }).join(", ");`, `<style>:root { --background: white; --ring: blue; } * { transition: none !important; }</style>${things.join("")}`));
  desk.write("one", "plugin.json", plugin({ server: undefined }));
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText("box true nothing, dialog true nothing, own thing true frame, option true frame, choice true frame, button true frame, link true outline");
});

test("host calls carry the answer or the refusal back", async ({ desk, stand, page }) => {
  await page.evaluate(() => { (window as any).answers = { "threads.list": { value: [1, 2] }, "threads.send": { value: null } }; });
  desk.write("one", "index.html", page_(`out.textContent = [await t3.threads.list(), await t3.threads.open({}).catch((error) => error.message), await t3.threads.send({ environmentId: "e", threadId: "t" }, "Hello")].join(" ");`));
  desk.write("one", "plugin.json", plugin({ server: undefined }));
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText("1,2 refused");
  expect(await stand.heard()).toContainEqual(expect.objectContaining({ method: "threads.send", input: { thread: { environmentId: "e", threadId: "t" }, text: "Hello" } }));
});

test("typed text comes back after an edit, a password doesn't", async ({ desk, stand }) => {
  const fields = `<input id="name"><textarea name="note"></textarea><input id="pin" type="password">`;
  desk.write("one", "index.html", page_(`const name = document.querySelector("#name"); name.oninput = () => { out.textContent = name.value.length; };`, fields));
  desk.write("one", "plugin.json", plugin({ server: undefined }));
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await stand.frame.locator("#pin").fill("1234");
  await stand.frame.locator("textarea").fill("a note");
  await stand.frame.locator("#name").fill("Ada");
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#name")).toHaveValue("Ada");
  await expect(stand.frame.locator("#out")).toHaveText("3");
  await expect(stand.frame.locator("#name")).toBeFocused();
  await expect(stand.frame.locator("textarea")).toHaveValue("a note");
  await expect(stand.frame.locator("#pin")).toHaveValue("");
  expect(JSON.stringify(await stand.heard())).not.toContain("1234");
});

test("an address the manifest doesn't name is out of reach, and the error says what to do", async ({ desk, stand }) => {
  desk.write("one", "index.html", page_(`out.textContent = await fetch("https://api.example.org/x").then(() => "through", () => "blocked");`));
  desk.write("one", "plugin.json", plugin({ server: undefined }));
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText("blocked");
  await expect.poll(async () => (await desk.plugin("one"))?.error).toMatch(/Not allowed: connect from https:\/\/api\.example\.org.*network:<host>/);
});

test("a named host is reached by a lasting connection, too, but only an encrypted one, and no other host", async ({ desk, stand, page }) => {
  // Names that never lead anywhere. A connection the browser lets out fails there; one it doesn't is told as such.
  const tried = ["wss://named.invalid/a", "wss://other.invalid/a", "wss://sub.named.invalid/a", "wss://named.invalid:8443/a", "ws://named.invalid/a"], opened: string[] = [];
  page.on("websocket", (socket) => opened.push(socket.url()));
  desk.write("one", "index.html", page_(`const blocked = []; addEventListener("securitypolicyviolation", ({ blockedURI }) => blocked.push(blockedURI));
    await Promise.all(${JSON.stringify(tried)}.map((url) => new Promise((done) => { try { new WebSocket(url).onerror = done; } catch { done(); } }))); await new Promise((done) => setTimeout(done, 200)); out.textContent = JSON.stringify(blocked);`));
  desk.write("one", "plugin.json", plugin({ server: undefined, uses: ["network:named.invalid"] }));
  await expect.poll(async () => (await desk.plugin("one"))?.uses).toEqual(["network:named.invalid"]);
  await stand.show("one", "index.html");
  await expect(stand.frame.locator("#out")).toHaveText(/^\[/);
  const blocked = (JSON.parse((await stand.frame.locator("#out").textContent())!) as string[]).map((url) => url.replace(/\/a?$/, "")).sort();
  expect(blocked).toEqual(tried.slice(1).map((url) => url.slice(0, -2)).sort());
  expect(opened).toEqual([tried[0]]);
});

test("a mistake is told with its file and line, and forgotten after the next edit", async ({ desk, stand }) => {
  desk.write("one", "index.html", `<!doctype html><script src="@page.js"></script><script src="code.js" crossorigin></script>`);
  desk.write("one", "code.js", "\n\nmissing();");
  desk.write("one", "plugin.json", plugin({ server: undefined }));
  await expect.poll(() => desk.plugin("one")).toBeTruthy();
  await stand.show("one", "index.html");
  await expect.poll(async () => (await desk.plugin("one"))?.error).toBe("missing is not defined (code.js:3)");
  desk.write("one", "code.js", "");
  await expect.poll(async () => (await desk.plugin("one"))?.error).toBeUndefined();
});

test("a page hears from where it was opened, once each time, and passes on an Escape it didn't use", async ({ desk, stand }) => {
  desk.write("one", "plugin.json", JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { modal: "a.html" } }));
  desk.write("one", "a.html", `<script src="@page.js"></script><input id="field"><p id="out"></p><script type="module">t3.onOpen(({ thread }) => { out.textContent += (thread?.threadId ?? "all") + " "; }); field.onkeydown = (event) => { if (event.key === "Escape") event.preventDefault(); };</script>`);
  await expect.poll(async () => (await desk.plugin("one"))?.version).toBe("1");
  await stand.show("one", "a.html");
  const out = stand.frame.locator("#out"), context = (opened: object | null) => stand.tell({ t3: "context", value: { theme: { appearance: "light", variables: {} }, input: null, thread: null, language: "en", opened } });
  await expect(stand.frame.locator("#field")).toBeVisible();
  await context({ thread: null, count: 1 });
  await context({ thread: null, count: 1 });
  await context({ thread: { environmentId: "e", threadId: "a" }, count: 2 });
  await context({ thread: { environmentId: "e", threadId: "a" }, count: 3 });
  await expect(out).toHaveText("all a a");
  const escapes = async () => (await stand.heard()).filter((one) => one.t3 === "escape").length;
  await stand.frame.locator("#field").press("Escape");
  await stand.frame.locator("body").evaluate((body) => { body.tabIndex = -1; body.focus(); });
  await stand.page.keyboard.press("Escape");
  await expect.poll(escapes).toBe(1);
});
