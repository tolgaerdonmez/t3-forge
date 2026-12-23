/** Mods with full access: their script runs in T3 Code's own page, with T3 Code's own modules. */
import { type Desk, expect, test } from "../support/desk.ts";

test.use({ mods: [] });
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
      await page.getByRole("button", { name: "Start a thread" }).click();
      await expect(page.locator("li[data-thread-item]", { hasText: "Started by a mod" }).first()).toBeVisible();
      await expect(page.locator("main").getByText("Hello from a mod").first()).toBeVisible();
      expect(await problem(desk, "starter")).toBe("");
      expect(await t3.stillHere()).toBe(true);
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
