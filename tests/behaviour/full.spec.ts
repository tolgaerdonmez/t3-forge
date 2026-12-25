/** Mods with full access: their script runs in T3 Code's own page, with T3 Code's own modules. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT } from "../../cli/run.ts";
import { compile } from "../../hub/full.ts";
import type { Page } from "@playwright/test";
import { type Desk, expect, test, world } from "../support/desk.ts";
import { t3Command } from "../support/t3.ts";

test.use({ mods: [] });
/** All checks share T3 Code's server, so a thread a check starts is removed again. `item`: its `data-thread-item`, or its id. */
async function removeThread(page: Page, item: string) {
  const row = page.locator(`li[data-thread-item$="${item}"]`).first();
  // A new thread's row can come a moment after its page opens; wait for it before deleting.
  await expect(row).toBeVisible({ timeout: 10_000 });
  // The menu does not open every time a row is pressed under a busy page.
  await expect(async () => {
    await row.locator("[data-sidebar-row]").click({ button: "right", position: { x: 70, y: 10 } });
    await expect(page.getByRole("menuitem", { name: /^delete/i }).first()).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 8000 });
  await page.getByRole("menuitem", { name: /^delete/i }).first().click();
  await page.getByRole("button", { name: /^confirm$/i }).click();
  await expect(row).toHaveCount(0);
  // Gone from the server too, before the page closes with the command on its way.
  const id = item.split(":").at(-1)!;
  await expect.poll(async () => (JSON.parse(await t3Command(world().checkout, path.dirname(world().state), ["thread", "list", "--json"])) as { threadId: string }[]).some((one) => one.threadId === id), { timeout: 10_000 }).toBe(false);
}
const threadIn = (page: Page) => { const url = new URL(page.url()); return decodeURIComponent((url.hash || url.pathname).split("/").filter(Boolean).at(-1)!); };
export const full = (desk: Desk, id: string, script: string, more: object = {}) => {
  desk.write(id, "main.tsx", script);
  desk.write(id, "mod.json", JSON.stringify({ api: 1, title: id, icon: "x", version: "1", access: "full", main: "main.tsx", ...more }));
};
const HEAD = `import { SidebarThreadHeader } from "~/components/sidebar/SidebarThreadHeader";\n`;
const before = (id: string, word: string) => `${HEAD}export default (t3) => { t3.wrap(SidebarThreadHeader, (T3) => (props) => <div data-around="${id}"><em>${word}</em><T3 {...props} /></div>); };`;
const problem = async (desk: Desk, id: string) => (await desk.mod(id))?.error ?? "";

/** T3 Code's own button and its call to its server. */
const STARTER = `import { useRouter } from "@tanstack/react-router";
${HEAD}import { Button } from "~/components/ui/button";
import { readThreadShells } from "~/state/entities";
export default (t3) => {
  const Start = () => {
    const router = useRouter();
    const start = async () => {
      const { environmentId, projectId, modelSelection, runtimeMode } = readThreadShells()[0];
      const { threadId } = await t3.call("orchestration.launchThread", {
        commandId: crypto.randomUUID(), projectId, title: "Started by a mod", modelSelection, runtimeMode, interactionMode: "default",
        workspaceStrategy: { type: "root" }, initialMessage: { text: "Hello from a mod", attachments: [] },
      }, environmentId);
      void router.navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
    };
    return <Button size="sm" variant="outline" onClick={() => void start()}>Start a thread</Button>;
  };
  t3.wrap(SidebarThreadHeader, (T3) => (props) => <><div style={{ padding: "4px 12px" }}><Start /></div><T3 {...props} /></>);
};`;
for (const surface of ["desktop", "browser"] as const)
  test.describe(surface, () => {
    test.use({ surface });
    test(`starts a thread with T3 Code's own call, ${surface}`, async ({ t3, desk, page }) => {
      full(desk, "starter", STARTER);
      let started = "";
      try {
        await page.getByRole("button", { name: "Start a thread" }).click();
        const row = page.locator("li[data-thread-item]", { hasText: "Started by a mod" }).first();
        await expect(row).toBeVisible();
        await expect(page.locator("main").getByText("Hello from a mod").first()).toBeVisible();
        started = threadIn(page);
        expect(await problem(desk, "starter")).toBe("");
        expect(await t3.stillHere()).toBe(true);
      } finally { if (started) await removeThread(page, started); }
    });
  });

test("two around the same part: both show, in the order of their names; one goes, the other stays", async ({ t3, desk, page }) => {
  full(desk, "b-inner", before("b", "Second")); full(desk, "a-outer", before("a", "First"));
  await expect(page.locator('[data-around="b"] [data-around="a"]')).toBeVisible();
  await expect(page.getByText("First")).toBeVisible();
  await expect(page.getByText("Second")).toBeVisible();
  desk.write("a-outer", "mod.json", "{}");
  await expect(page.getByText("First")).toHaveCount(0);
  await expect(page.getByText("Second")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Search threads" })).toHaveCount(1);
  expect(await t3.stillHere()).toBe(true);
});

/** What OpenBot needs: entries of its own in the list behind "@". The page was built with this name in it. */
const MENU = "~/components/chat/useComposerMenuItems#useComposerMenuItems";
test("a hook of T3 Code gives what a mod adds to it, and T3 Code's own again without the mod", async ({ t3, desk, page }) => {
  full(desk, "bots", `import { useComposerMenuItems } from "~/components/chat/useComposerMenuItems";
import { useState } from "react";
export default (t3) => { t3.wrap(useComposerMenuItems, (own) => (input) => { const all = own(input), [bot] = useState({ id: "bot", type: "slash-command", command: "model", label: "Scout", description: "A bot of mine" }); return { ...all, items: [bot, ...all.items] }; }); };`, { wraps: [MENU] });
  const box = page.locator("[contenteditable=true]").first(), menu = page.getByRole("option", { name: /Scout/ });
  await expect.poll(async () => { await box.click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.press("Backspace"); await page.keyboard.type("@s"); return menu.count(); }, { timeout: 9000 }).toBeGreaterThan(0);
  expect(await problem(desk, "bots")).toBe("");
  desk.write("bots", "mod.json", "{}");
  await expect.poll(async () => { await box.click(); await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.press("Backspace"); await page.keyboard.type("@s"); return menu.count(); }, { timeout: 9000 }).toBe(0);
  expect(await t3.stillHere()).toBe(true);
});

test("one that uses what T3 Code doesn't have, or the page doesn't hold yet, stays out and says so", async ({ t3, desk, page }) => {
  full(desk, "gone", `${HEAD}import { useNever } from "~/state/entities";\nexport default (t3) => { t3.wrap(SidebarThreadHeader, () => () => <b>{String(useNever)}</b>); };`);
  full(desk, "call", `export default (t3) => { t3.mount(() => <i onClick={() => t3.call("threads.never", {})}>Never seen</i>); };`);
  full(desk, "later", `import { DiffPanel } from "~/components/DiffPanel";\nexport default (t3) => { t3.mount(() => <i>Never seen {String(DiffPanel)}</i>); };`);
  await expect.poll(() => problem(desk, "gone")).toBe("It uses useNever from ~/state/entities, which this T3 Code doesn't have");
  await expect.poll(() => problem(desk, "call")).toBe(`It uses the call "threads.never", which this T3 Code doesn't have`);
  await expect.poll(() => problem(desk, "later")).toMatch(/^It uses ~\/components\/DiffPanel, which T3 Code's page gets when it is built anew$/);
  await expect(page.getByRole("combobox", { name: "Search threads" })).toBeVisible();
  await expect(page.getByText("Never seen")).toHaveCount(0);
  // Repaired, it runs, and nothing old is said of it.
  full(desk, "gone", before("gone", "Repaired"));
  await expect(page.getByText("Repaired")).toBeVisible();
  await expect.poll(() => problem(desk, "gone")).toBe("");
  expect(await t3.stillHere()).toBe(true);
});
test("one that throws, at its start or while it draws, leaves T3 Code's part as it was, and the others", async ({ t3, desk, page }) => {
  full(desk, "a-throws", `export default () => { throw new Error("at its start"); };`);
  full(desk, "b-draws", `${HEAD}export default (t3) => { t3.wrap(SidebarThreadHeader, () => () => { throw new Error("while it draws"); }); };`);
  full(desk, "c-good", `${HEAD}export default (t3) => { t3.wrap(SidebarThreadHeader, (T3) => (props) => <><em>Still good</em><T3 {...props} /></>); t3.mount(() => <i>Mounted</i>); };`);
  full(desk, "d-wrap", `${HEAD}export default (t3) => { t3.wrap(SidebarThreadHeader, () => { throw new Error("while wrapping"); }); };`);
  await expect(page.getByText("Still good")).toBeVisible();
  await expect(page.getByText("Mounted")).toBeAttached();
  await expect(page.getByRole("combobox", { name: "Search threads" })).toBeVisible();
  await expect.poll(() => problem(desk, "a-throws")).toBe("at its start");
  await expect.poll(() => problem(desk, "b-draws")).toBe("while it draws");
  await expect.poll(() => problem(desk, "d-wrap")).toBe("while wrapping");
  expect([await problem(desk, "c-good"), await t3.stillHere()]).toEqual(["", true]);
});
test("an edit is on screen without a reload, half-written text stays, and what is switched off tidies up", async ({ t3, desk, page }) => {
  const script = (word: string) => `${HEAD}export default (t3) => { document.title = "${word}"; t3.wrap(SidebarThreadHeader, (T3) => (props) => <><em>${word}</em><T3 {...props} /></>); return () => { document.body.dataset.tidied = "${word}"; }; };`;
  full(desk, "live", script("Before"));
  await expect(page.getByText("Before", { exact: true })).toBeVisible();
  await page.locator("[contenteditable=true]").first().click();
  await page.keyboard.type("Half a sentence");
  desk.write("live", "main.tsx", script("After"));
  await expect(page.getByText("After", { exact: true })).toBeVisible();
  await expect(page.getByText("Before", { exact: true })).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-tidied", "Before");
  await expect(page.getByText("Half a sentence")).toBeVisible();
  await desk.ask("/switch", { method: "POST", body: JSON.stringify({ key: "own/live", on: false }) });
  await expect(page.getByText("After", { exact: true })).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-tidied", "After");
  expect(await t3.stillHere()).toBe(true);
});
test.describe("a browser", () => {
  test.use({ surface: "browser" });
  test("one that never ends costs one window: the next runs without such mods, says so, and tries again after an edit", async ({ t3, desk, page }) => {
    full(desk, "stuck", `export default () => { for (;;); };`);
    // That window stands still, and so does whoever asks it something.
    await page.goto(t3.address("card"), { waitUntil: "commit" });
    await expect.poll(() => page.evaluate(() => 1, undefined).then(() => "runs"), { timeout: 100 }).toBe("runs").catch(() => {});
    await new Promise((done) => setTimeout(done, 2500));
    const next = await page.context().newPage();
    void page.close().catch(() => {});
    await next.goto(t3.address("card"));
    await expect(next.locator("li[data-thread-item]").first()).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => problem(desk, "stuck")).toMatch(/last window stood still.*runs without them/);
    full(desk, "stuck", `export default (t3) => { t3.mount(() => <i>Runs again</i>); };`);
    await expect(next.getByText("Runs again")).toBeAttached();
    await expect.poll(() => problem(desk, "stuck")).toBe("");
  });
});

test("the template works as it comes: its page opens, lists the threads and starts one", async ({ t3, desk, page }) => {
  for (const file of ["mod.json", "main.tsx"]) desk.write("template", file, fs.readFileSync(path.join(ROOT, "templates/full", file), "utf8").replaceAll("{title}", "Template").replaceAll("{id}", "template"));
  let started = "";
  try {
    await page.getByRole("button", { name: "Template", exact: true }).click();
    await expect(page.locator("main").getByRole("heading", { name: /^\d+ threads$/ })).toBeVisible();
    const before = threadIn(page);
    await page.getByRole("button", { name: /^Start one in/ }).click();
    await expect.poll(() => threadIn(page)).not.toBe(before);
    await expect(page.locator("li[data-thread-item]", { hasText: "Template" }).first()).toBeVisible();
    // It went to the new thread, so the page is closed.
    await expect(page.getByRole("heading", { name: /^\d+ threads$/ })).toHaveCount(0);
    started = threadIn(page);
    expect([await problem(desk, "template"), await t3.stillHere()]).toEqual(["", true]);
  } finally { if (started) await removeThread(page, started); }
});
test("the script is made of the mod's own files, and says what it wants from T3 Code", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "script-")), web = path.join(world().checkout, "apps/web");
  const made = async (files: Record<string, string>) => { for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text); return compile(folder, "main.tsx", web).catch((error: Error) => error.message); };
  try {
    const good = await made({ "words.ts": `export const word = "from another file";`, "look.css": ".a { color: red }", "main.tsx": `import type { T3 } from "t3-forge";\nimport { Button as B } from "~/components/ui/button";\nimport * as all from "effect/Option";\nimport { word } from "./words";\nimport css from "./look.css";\nexport default (t3: T3) => { t3.call("server.getConfig", {}); return [<B>{word}{css}</B>, all, () => import("~/components/DiffPanel")]; };` });
    if (typeof good === "string") throw new Error(good);
    expect({ ...good, code: "" }).toEqual({ needs: { "react/jsx-runtime": good.needs["react/jsx-runtime"], "~/components/ui/button": ["Button"], "effect/Option": [] }, later: ["~/components/DiffPanel"], calls: ["server.getConfig"], code: "" });
    for (const part of ["from another file", "color: red", 'T3["~/components/ui/button"]', 'T3.later("~/components/DiffPanel")']) expect(good.code).toContain(part);
    // What lies outside is in nobody's checksum.
    fs.writeFileSync(path.join(path.dirname(folder), "outside-of-it.ts"), "export const x = 1;");
    expect(await made({ "main.tsx": `import { x } from "../outside-of-it";\nexport default x;` })).toBe("main.tsx imports ../outside-of-it, which lies outside the mod's folder");
    fs.symlinkSync(path.join(path.dirname(folder), "outside-of-it.ts"), path.join(folder, "link.ts"));
    expect(await made({ "main.tsx": `import { x } from "./link";\nexport default x;` })).toMatch(/lies outside the mod's folder/);
    expect(await made({ "main.tsx": `import { x } from "./nowhere";\nexport default x;` })).toBe("main.tsx imports ./nowhere, which isn't there");
  } finally { fs.rmSync(folder, { recursive: true, force: true }); fs.rmSync(path.join(path.dirname(folder), "outside-of-it.ts"), { force: true }); }
});
