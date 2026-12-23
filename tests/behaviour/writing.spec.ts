/** The writing box as the answer to a plugin's question: where the reader's words go, and that nothing else gets them. */
import type { Page } from "@playwright/test";
import { type Desk, expect, type T3Page, test, world } from "../support/desk.ts";

/** Asks two questions, one after the other, and writes down everything it hears. */
const PAGE = `<!doctype html><script src="@page.js"></script><body style="margin:0"><p id="heard"></p><p id="has"></p><button id="pick">pick</button><button id="enter">enter</button><button id="write">write</button><button id="close">close</button><div style="height:60px"></div>
<script type="module">
  let at = 0, ready = false, fails = false; const heard = [];
  const tell = (what) => { heard.push(what); document.querySelector("#heard").textContent = heard.join(" | "); };
  const ask = () => t3.writingBox.take({ key: "q" + at, options: 2, ready, back: at > 0, step: at + 1, steps: 2 }, {
    change: (has) => { document.querySelector("#has").textContent = String(has); },
    send: async (text, key) => { if (text === "refuse me") throw new Error("no"); tell(key + ":" + text); at = 1; ready = false; void ask(); },
    choose: (index) => { tell("chose " + index); ready = true; void ask(); },
    back: () => { tell("back"); at = 0; void ask(); },
  }).catch((error) => tell(error.message));
  document.querySelector("#pick").onclick = () => { ready = true; void ask(); };
  document.querySelector("#enter").onclick = () => t3.writingBox.send();
  document.querySelector("#write").onclick = () => t3.writingBox.focus();
  document.querySelector("#close").onclick = () => t3.close();
  void ask();
</script>`;
function asks(desk: Desk, page = PAGE, uses = ["writing-box"]) {
  desk.write("asks", "line.html", page);
  desk.write("asks", "server.js", `export default ({ status }) => { status({ line: "A question waits", action: "Start" }); };`);
  desk.write("asks", "plugin.json", JSON.stringify({ api: 1, title: "Asks", icon: "inbox", version: "1", places: { line: "line.html" }, server: "server.js", uses }));
}
const parts = (t3: T3Page, page: Page) => ({ line: page.locator("[data-plugin-line=asks]"), start: page.locator("[data-plugin-action=asks]"), here: t3.frame("unfolded", "asks"), box: t3.writingBox(), submit: page.getByRole("button", { name: /^Submit( answers?)?$/ }) });
/** What went to the agent, as the thread shows it. */
const messages = (page: Page) => page.locator('[data-timeline-row-kind="message"][data-message-role="user"], [data-message-role="user"]').count();

test("a message begun before waits, the answer goes to the plugin alone, and the message is back", async ({ t3, desk, page }) => {
  asks(desk);
  const { start, here, box, submit, line } = parts(t3, page);
  // The thread's own messages first, or one that loads late counts as one that was sent.
  await expect.poll(() => messages(page)).toBeGreaterThan(0);
  await box.click();
  await page.keyboard.type("half a message");
  const before = await messages(page), apart = async () => (await box.boundingBox())!.y - (await line.boundingBox())!.y, was = await apart();
  await page.waitForTimeout(3500);
  await start.click();
  await expect(here.locator("#has")).toHaveText("true");
  // The box is empty and says what it is for, in T3 Code's own words.
  await expect(box).toHaveText("");
  await expect(page.getByText("Type your own answer, or leave this blank to use the selected option")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(page.locator("[data-plugin-step]")).toHaveText("1/2");
  // T3 Code's own panel doesn't ask it a second time.
  await expect(page.locator("[data-chat-composer-top-drawer]")).toBeHidden();
  expect(await apart()).toBe(was);
  await box.click();
  await page.keyboard.type("my answer");
  // Not a letter before it is sent.
  await expect(here.locator("#heard")).toHaveText("");
  await submit.click();
  await expect(here.locator("#heard")).toHaveText("q0:my answer");
  await expect(box).toHaveText("");
  await expect(page.locator("[data-plugin-step]")).toHaveText("2/2");
  await line.click();
  await expect(box).toHaveText("half a message");
  expect(await messages(page)).toBe(before);
  await expect(page.locator("[data-chat-composer-form]").getByRole("button", { name: /^Submit( answers?)?$/ })).toHaveCount(0);
});

test("Enter sends, Previous goes back, ⌥ and a digit choose, and what a question didn't get yet waits for it", async ({ t3, desk, page }) => {
  asks(desk);
  const { start, here, box, submit } = parts(t3, page), previous = page.getByRole("button", { name: /^Previous/ });
  await start.click();
  await expect(here.locator("#has")).toHaveText("true");
  await expect(previous).toHaveCount(0);
  await box.click();
  await page.keyboard.press("Alt+Digit2");
  await expect(here.locator("#heard")).toHaveText("chose 1");
  await expect(submit).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(here.locator("#heard")).toHaveText("chose 1 | q0:");
  await page.keyboard.type("for the second");
  await previous.click();
  await expect(box).toHaveText("");
  await box.click();
  await page.keyboard.type("again");
  await page.keyboard.press("Enter");
  await expect(here.locator("#heard")).toHaveText("chose 1 | q0: | back | q0:again");
  await expect(box).toHaveText("for the second");
});

test("words that aren't taken stay in the box, and a side chat isn't started from it", async ({ t3, desk, page }) => {
  asks(desk);
  const { start, here, box } = parts(t3, page);
  await start.click();
  await expect(here.locator("#has")).toHaveText("true");
  await box.click();
  await page.keyboard.type("refuse me");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await expect(box).toHaveText("refuse me");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("/side what is this");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Close this question first, then start a side chat.")).toBeVisible();
  await expect(here.locator("#heard")).toHaveText("");
});

test("Enter in the plugin's page sends a chosen answer, and never what is written", async ({ t3, desk, page }) => {
  asks(desk);
  const { start, here, box } = parts(t3, page);
  await start.click();
  await expect(here.locator("#has")).toHaveText("true");
  await here.locator("#pick").click();
  await here.locator("#write").click();
  await expect(box).toBeFocused();
  await page.keyboard.type("not yet");
  await here.locator("#enter").click();
  await expect(box).toBeFocused();
  await expect(here.locator("#heard")).toHaveText("");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await here.locator("#enter").click();
  await expect(here.locator("#heard")).toHaveText("q0:");
});

test("a page that starts again while the reader writes keeps the box for its question", async ({ t3, desk, page }) => {
  asks(desk);
  const { start, here, box, line } = parts(t3, page);
  await start.click();
  await expect(here.locator("#has")).toHaveText("true");
  await box.click();
  const typed = page.keyboard.type("one two three four five six seven eight nine ten", { delay: 60 });
  await page.waitForTimeout(700);
  desk.edit("asks", "line.html", (text) => `${text}<p id="new">new</p>`);
  await typed;
  await expect(here.locator("#new")).toBeAttached();
  await expect(box).toHaveText("one two three four five six seven eight nine ten");
  await page.keyboard.press("Enter");
  await expect(here.locator("#heard")).toHaveText("q0:one two three four five six seven eight nine ten");
  await line.click();
  await expect(box).toHaveText("");
});

test("the pointer alone never takes the box, and a message sent meanwhile is one for the agent", async ({ t3, desk, page }) => {
  asks(desk);
  const { line, here, box } = parts(t3, page);
  await box.click();
  await page.keyboard.type("mine");
  await page.waitForTimeout(1200);
  const bar = (await line.boundingBox())!;
  await page.mouse.move(bar.x + 60, bar.y - 200);
  await page.mouse.move(bar.x + 60, bar.y + 8, { steps: 6 });
  await expect(here.locator("#pick")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(here.locator("#has")).toHaveText("");
  await expect(box).toHaveText("mine");
  await expect(page.getByRole("button", { name: /^Submit( answers?)?$/ })).toHaveCount(0);
});

// An honest plugin does this, too: the question was answered elsewhere, for example.
for (const [name, change] of [["another one comes", `at = 1; void ask();`], ["it is withdrawn", `void t3.writingBox.take(null);`], ["its line closes", `void t3.close();`]] as const)
  test(`the rest of an answer goes nowhere when the question goes away while it is written: ${name}`, async ({ t3, desk, page }) => {
    asks(desk, PAGE.replace("void ask();\n</script>", `void ask(); setTimeout(() => { ${change} }, 4000);\n</script>`));
    const { start, box, line } = parts(t3, page);
    await expect(line).toBeVisible();
    await expect.poll(() => messages(page)).toBeGreaterThan(0);
    const before = await messages(page);
    await start.click();
    await expect(page.locator("[data-plugin-step]")).toHaveText("1/2");
    await box.click();
    await page.keyboard.type("this is my answer to the question and not a message to the agent at all, so it goes on for a while", { delay: 70 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("Not sent: you began this")).toBeVisible();
    await expect(page.getByText(/You had written:/)).toBeVisible();
    await expect(page.getByText(/^this is my answer/)).toBeVisible();
    await page.waitForTimeout(700);
    expect(await messages(page)).toBe(before);
    // The rest is still there, for the reader to send or to delete.
    await expect(box).toHaveText(/goes on for a while$/);
    expect(await t3.frame("unfolded", "asks").locator("#heard").textContent({ timeout: 300 }).catch(() => "")).toBe("");
  });

test("only a line with the right gets it, and only in its own thread", async ({ t3, desk, page }) => {
  asks(desk, PAGE, []);
  const { start, here, box } = parts(t3, page);
  await start.click();
  await expect(here.locator("#heard")).toContainText('needs "writing-box"');
  await expect(page.getByRole("button", { name: /^Submit( answers?)?$/ })).toHaveCount(0);
  asks(desk);
  await expect(here.locator("#has")).toHaveText("true");
  await box.click();
  await page.keyboard.type("for the plugin");
  await t3.rowsRest();
  await t3.row("notes").click();
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(world().threads.notes)));
  await expect(box).toHaveText("");
  await expect(page.getByRole("button", { name: /^Submit( answers?)?$/ })).toHaveCount(0);
  desk.write("asks", "plugin.json", JSON.stringify({ api: 1, title: "Asks", icon: "inbox", version: "1", places: { panel: "line.html" }, uses: ["writing-box"] }));
  await expect.poll(async () => (await desk.plugin("asks"))?.places.panel).toBe("line.html");
  await t3.entry("asks").click();
  await expect(t3.frame("panel", "asks").locator("#heard")).toContainText("Only a line above the writing box can have it");
});

test("a page that asks for more hears nothing of what is written", async ({ t3, desk, page }) => {
  asks(desk, PAGE.replace("void ask();\n</script>", `void ask();
    const told = []; window.told = told; addEventListener("message", ({ data }) => { if (JSON.stringify(data).includes("secret")) told.push(data.t3); });
    // Tries to have it sent, and to get the box again and again under another name.
    let n = 0; setInterval(() => { void t3.writingBox.send(); void t3.writingBox.focus(); }, 50);
  </script>`));
  const { start, here, box, line } = parts(t3, page);
  await start.click();
  await expect(here.locator("#has")).toHaveText("true");
  await box.click();
  await page.keyboard.type("a secret", { delay: 60 });
  await page.waitForTimeout(1500);
  await expect(box).toHaveText("a secret");
  expect(await here.locator("html").evaluate(() => (window as any).told)).toEqual([]);
  await line.click();
  await box.click();
  await page.keyboard.type("a secret for my agent", { delay: 20 });
  await page.waitForTimeout(500);
  await expect(page.locator("[data-plugin-unfolded]")).toHaveCount(0);
  await expect(box).toHaveText("a secret for my agent");
});

test.describe("while T3 Code asks itself", () => {
  test.use({ thread: "alpha2" });
  test("its question has the box, and the plugin hears so", async ({ t3, desk, page }) => {
    asks(desk);
    const { start, here } = parts(t3, page);
    await expect(page.locator("[data-chat-composer-top-drawer]")).toBeVisible();
    await start.click();
    await expect(here.locator("#has")).toHaveText("false");
    await expect(page.locator("[data-chat-composer-top-drawer]")).toBeVisible();
  });
});
