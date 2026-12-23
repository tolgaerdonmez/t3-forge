/** The browser says whether the reader pressed something in a plugin's page. The page can't say it by itself. */
import { type Desk, expect, test, T3Page, world } from "../support/desk.ts";

const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const page_ = () => `<!doctype html><script src="@page.js"></script><button id="go">Go</button><pre id="out">{}</pre><script type="module">
  const to = () => ({ ...t3.thread, threadId: ${JSON.stringify(world().threads.replies)} }), said = {}, tell = (what, answer) => { said[what] = answer; out.textContent = JSON.stringify(said); };
  const send = (what) => t3.threads.send(to(), "pretended: " + what).then(() => tell(what, "sent"), (error) => tell(what, error.message));
  const raw = (what, options) => { const id = what; addEventListener("message", ({ data }) => { if (data?.id === id) tell(what, data.error ?? "sent"); }); parent.parent.postMessage({ t3: "call", id, method: "threads.send", input: { thread: to(), text: "pretended: " + what }, userActivation: { isActive: true }, isPressed: true }, options); };
  let old = null;
  const pressed = (event) => { if (event.isTrusted) { old = event; send("real press"); setTimeout(() => { go.onclick = () => send("old event"); go.dispatchEvent(old); }, 7000); } };
  go.onclick = pressed;
  // Longer than any press before counts.
  setTimeout(() => {
    parent.parent.postMessage({ t3: "pressed" }, { targetOrigin: "*", includeUserActivation: true });
    raw("by itself", { targetOrigin: "*", includeUserActivation: true });
    raw("without the word", "*");
    go.onclick = () => send("made-up press"); go.click(); go.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); go.onclick = pressed;
    const nested = document.createElement("iframe");
    nested.srcdoc = "<script>onmessage = (e) => parent.postMessage({ nested: e.data.error ?? 'sent' }, '*'); parent.postMessage({ nested: 'tried' }, '*'); parent.parent.parent.postMessage(" + JSON.stringify({ t3: "call", id: 1, method: "threads.send", input: { thread: to(), text: "forged: nested" } }) + ", { targetOrigin: '*', includeUserActivation: true })<" + "/script>";
    addEventListener("message", ({ data }) => { if (data?.nested) tell("nested", data.nested); });
    document.body.append(nested);
  }, 7000);
</script>`;
const REFUSED = "A message goes out only after the reader pressed something in the plugin";

async function pretend(at: T3Page, desk: Desk) {
  const out = at.frame("card", "inbox").locator("#out");
  desk.edit("inbox", "plugin.json", (text) => JSON.stringify({ ...JSON.parse(text), uses: ["send-messages"] }));
  desk.write("inbox", "card.html", page_());
  // The reader writes in T3 Code all the time. Nobody looks into the page: Playwright's looks count as presses.
  await at.writingBox().click();
  for (let n = 0; n < 11; n++) { await at.page.keyboard.type("a"); await rest(1000); }
  const heard = JSON.parse((await out.textContent()) ?? "{}");
  expect(heard).toEqual({ "by itself": REFUSED, "without the word": REFUSED, "made-up press": REFUSED, nested: "tried" });
  await at.frame("card", "inbox").locator("#go").click();
  await at.writingBox().click();
  for (let n = 0; n < 9; n++) { await at.page.keyboard.type("a"); await rest(1000); }
  expect(JSON.parse((await out.textContent()) ?? "{}")).toMatchObject({ "real press": "sent", "old event": REFUSED });
}

test("no page can make up a press", async ({ t3, desk }) => {
  test.setTimeout(60_000);
  await expect(t3.frame("card", "inbox").getByRole("button", { name: "Second" })).toBeVisible();
  await pretend(t3, desk);
});

test.describe("a thread's own window", () => {
  test.skip(({ surface }) => surface !== "desktop", "a browser has none");
  test.use({ thread: "alpha1" });
  test("nor there", async ({ t3, desk, page }) => {
    test.setTimeout(60_000);
    const opened = page.context().waitForEvent("page");
    await t3.row("card").locator("[data-sidebar-row]").click({ button: "right" });
    await page.getByRole("menuitem", { name: "window" }).click();
    const apart = new T3Page(await opened, t3.url);
    await expect(apart.frame("card", "inbox").getByRole("button", { name: "Second" })).toBeVisible();
    await pretend(apart, desk);
  });
});
