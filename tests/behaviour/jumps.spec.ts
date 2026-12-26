/** A list mod names where T3 Code's number jumps lead, and the hints follow. */
import fs from "node:fs";
import path from "node:path";
import { type Desk, expect, test, world } from "../support/desk.ts";

test.use({ thread: "login" });

const threads = () => world().threads;
const idOf = (name: keyof ReturnType<typeof threads>) => `${world().environmentId}:${threads()[name]}`;
const ORDER = ["alpha", "alpha1", "beta", "beta1", "card", "notes", "libraries", "login", "replies", "alpha2", "alpha3", "beta2"] as const;
const modifierOf = (page: { evaluate<T>(fn: () => T): Promise<T> }) => page.evaluate(() => (/Mac/i.test(navigator.platform) ? "Meta" : "Control"));

/** A list mod that puts Alpha, its worker, Beta and its worker first and names `jumps`. */
function leadsMod(desk: Desk, jumps: readonly string[], draw = true) {
  const order = ORDER.map(idOf), alpha = idOf("alpha"), alpha1 = idOf("alpha1"), beta = idOf("beta"), beta1 = idOf("beta1");
  desk.write("leads", "mod.json", JSON.stringify({ api: 1, title: "Leads", icon: "list-tree", version: "1", places: { list: "threads.js" } }));
  desk.write("leads", "threads.js", `
    const ORDER = ${JSON.stringify(order)}, JUMPS = ${JSON.stringify(jumps)}, DRAW = ${JSON.stringify(draw)};
    const esc = (text) => String(text).replace(/[&<>"]/g, (char) => \`&#\${char.charCodeAt(0)};\`);
    export default {
      list(threads) {
        const known = new Map(threads.map((thread) => [thread.id, thread]));
        return ORDER.flatMap((id) => {
          const thread = known.get(id);
          if (!thread) return [];
          const under = id === ${JSON.stringify(alpha1)} ? ${JSON.stringify(alpha)} : id === ${JSON.stringify(beta1)} ? ${JSON.stringify(beta)} : undefined;
          return [{ id, ...(under ? { under } : {}), ...(DRAW ? { html: \`<span data-t3="title">\${esc(thread.title)}</span>\` } : {}) }];
        });
      },
      jumps() { return JUMPS; },
    };
  `);
}

const ready = async (t3: { page: import("@playwright/test").Page; row: (name: "alpha") => import("@playwright/test").Locator }) => {
  await expect(t3.row("alpha")).toHaveAttribute("data-mod-row", "");
  await expect(t3.row("beta")).toHaveAttribute("data-mod-row", "");
};

test("⌘1 opens the mod's first jump, not the row above it; workers are skipped; hints name only jumps", async ({ t3, desk, page }) => {
  leadsMod(desk, [idOf("notes"), idOf("libraries")]);
  await ready(t3 as never);
  const mod = await modifierOf(page);
  // The list has Alpha, its worker, Beta... first; the jumps lead elsewhere.
  expect((await t3.order()).slice(0, 4)).toEqual(["alpha", "alpha1", "beta", "beta1"]);
  await page.keyboard.press("ControlOrMeta+Digit1");
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
  await t3.open("login");
  await ready(t3 as never);
  await page.keyboard.press("ControlOrMeta+Digit2");
  await expect.poll(() => t3.isOpen("libraries")).toBe(true);
  await t3.open("login");
  await ready(t3 as never);
  await page.keyboard.down(mod);
  await page.waitForTimeout(350);
  const hints = await page.locator("li[data-thread-item]").evaluateAll((rows) => rows.map((row) => ({ id: (row as HTMLElement).dataset.threadItem, label: row.querySelector("[data-jump-hint]")?.textContent ?? null })));
  await page.keyboard.up(mod);
  const label = (id: string) => hints.find((one) => one.id === id)?.label;
  expect(label(idOf("notes"))).toMatch(/1$/);
  expect(label(idOf("libraries"))).toMatch(/2$/);
  expect(label(idOf("alpha"))).toBeNull();
  expect(label(idOf("alpha1"))).toBeNull();
  expect(label(idOf("beta"))).toBeNull();
  expect(label(idOf("beta1"))).toBeNull();
  // A number with no jump keeps T3 Code's own row: third in the list is Beta.
  await page.keyboard.press("ControlOrMeta+Digit3");
  await expect.poll(() => t3.isOpen("beta")).toBe(true);
});

test("a draft at the top shows no jump hint, and a jump doesn't open it", async ({ t3, desk, page }) => {
  leadsMod(desk, [idOf("notes")]);
  await ready(t3 as never);
  await page.getByRole("button", { name: /^New thread/ }).first().click();
  await expect(page).toHaveURL(/\/draft\//);
  await t3.writingBox().click();
  await page.keyboard.type("a draft");
  // The draft is listed above the threads once the reader goes elsewhere.
  await t3.rowsRest();
  await t3.row("login").locator("[data-sidebar-row]").click();
  await expect.poll(() => t3.isOpen("login")).toBe(true);
  const draft = page.getByTestId("sidebar-draft-row");
  await expect(draft).toBeVisible();
  const mod = await modifierOf(page);
  await page.keyboard.down(mod);
  await page.waitForTimeout(350);
  await expect(draft.locator("[data-jump-hint]")).toHaveCount(0);
  await expect(t3.row("notes").locator("[data-jump-hint]")).toHaveText(/1$/);
  await page.keyboard.up(mod);
  await page.keyboard.press("ControlOrMeta+Digit1");
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
});

test("a jump closes a mod's page and opens its thread", async ({ t3, desk, page }) => {
  leadsMod(desk, [idOf("notes")]);
  await ready(t3 as never);
  await t3.entry("inbox").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator("[data-mod-page=inbox]")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Digit1");
  await expect.poll(() => t3.isOpen("notes")).toBe(true);
  await expect(page.locator("[data-mod-page=inbox]")).toHaveCount(0);
});

test("without jumps, T3 Code's own jumps and hints are unchanged", async ({ t3, desk, page }) => {
  leadsMod(desk, [], false);
  await expect.poll(async () => (await t3.order()).slice(0, 4)).toEqual(["alpha", "alpha1", "beta", "beta1"]);
  const mod = await modifierOf(page);
  await page.keyboard.down(mod);
  await page.waitForTimeout(350);
  // T3 Code labels the rows it counts: Alpha 1, its worker 2, Beta 3.
  await expect(t3.row("alpha").locator("[data-jump-hint]")).toHaveText(/1$/);
  await expect(t3.row("alpha1").locator("[data-jump-hint]")).toHaveText(/2$/);
  await expect(t3.row("beta").locator("[data-jump-hint]")).toHaveText(/3$/);
  await page.keyboard.up(mod);
  await page.keyboard.press("ControlOrMeta+Digit2");
  await expect.poll(() => t3.isOpen("alpha1")).toBe(true);
});

test("with no list mod, T3 Code opens the first row with ⌘1", async ({ t3, page }) => {
  const first = (await page.locator("li[data-thread-item]").first().getAttribute("data-thread-item"))!;
  const threadId = decodeURIComponent(first.slice(first.indexOf(":") + 1));
  await page.keyboard.press("ControlOrMeta+Digit1");
  await expect.poll(() => decodeURIComponent(page.url())).toContain(`/${encodeURIComponent(threadId)}`.replaceAll("%3A", ":"));
});

test("a remapped thread.jump command is followed, not hardcoded digits", async ({ t3, desk, page }) => {
  const jumps = ["alpha", "alpha1", "beta", "beta1", "card", "libraries", "login", "replies", "notes"].map((name) => idOf(name as never));
  leadsMod(desk, jumps);
  await ready(t3 as never);
  const file = path.join(world().t3Home, "keybindings.json"), original = fs.readFileSync(file, "utf8");
  const write = (text: string) => { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); };
  try {
    const rules = (JSON.parse(original) as { key: string; command: string; when?: string }[]).filter((rule) => rule.command !== "thread.jump.9");
    write(JSON.stringify([...rules, { key: "mod+alt+9", command: "thread.jump.9" }]));
    const mod = await modifierOf(page);
    await expect.poll(async () => {
      await page.keyboard.down(mod);
      await page.keyboard.down("Alt");
      await page.waitForTimeout(280);
      const label = await t3.row("notes").locator("[data-jump-hint]").textContent().catch(() => null);
      await page.keyboard.up("Alt");
      await page.keyboard.up(mod);
      return label ?? "";
    }, { timeout: 10_000 }).toMatch(/Alt|⌥/);
    await t3.open("login");
    await ready(t3 as never);
    await page.keyboard.press("ControlOrMeta+Alt+9");
    await expect.poll(() => t3.isOpen("notes")).toBe(true);
  } finally { write(original); }
});
