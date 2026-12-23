/** Parts of @base.css that T3 Code only draws in its running app: a question, a tab, a menu, and what hover and focus do. */
import type { FrameLocator } from "@playwright/test";
import { expect, test, type T3Page, world } from "../support/desk.ts";
import { differs, pictureOf, pointsApart, stylesOf } from "./kit/compare.ts";
import { OURS } from "./kit/ours.ts";
import { theirParts } from "./kit/theirs.ts";

let THEIRS: Record<string, string> = {};
test.beforeAll(async () => { test.setTimeout(60_000); THEIRS = await theirParts(world().checkout); });
test.use({ plugins: [], thread: "alpha2", deviceScaleFactor: 2, contextOptions: { reducedMotion: "reduce" } });
const LIVE = `<button class="option" aria-pressed="false"><i class="radio"></i><span id="label">Strict schemas</span><kbd>1</kbd></button>
<div class="tabs"><button aria-selected="true">Kit</button><button aria-selected="false">Other</button></div>
<div class="menu" style="width: 200px"><button><i class="icon-pencil"></i>Rename</button><small>Sort</small></div>`;
async function kit(t3: T3Page, desk: import("../support/desk.ts").Desk): Promise<FrameLocator> {
  desk.write("kit", "index.html", `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body>${LIVE}</body>`);
  desk.write("kit", "plugin.json", JSON.stringify({ api: 1, title: "Kit", icon: "layers", version: "1", places: { panel: "index.html" } }));
  await t3.entry("kit").click();
  const frame = t3.frame("panel", "kit");
  await expect(frame.locator(".option")).toBeVisible();
  // T3 Code's palette comes a moment after the page, and the colors fade over to it.
  await expect.poll(() => frame.locator("html").evaluate((html) => html.style.getPropertyValue("--foreground"))).not.toBe("");
  await frame.locator("html").evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
  return frame;
}
const TEXT = ["font-size", "font-weight", "line-height", "color"], BOX = ["border-top-left-radius", "padding-left", "padding-top", "gap"];
for (const scheme of ["light", "dark"] as const) test.describe(scheme, () => {
  test.use({ colorScheme: scheme });
  test(`a question, a tab and a menu are T3 Code's own, ${scheme}`, async ({ desk, t3, page }) => {
    const frame = await kit(t3, desk), problems: string[] = [];
    const same = async (name: string, ours: string, theirs: import("@playwright/test").Locator, styles: string[]) => { await theirs.waitFor(); problems.push(...differs(name, await stylesOf(frame.locator(ours).first(), styles), await stylesOf(theirs, styles))); };
    const option = page.locator("[data-slot=composer-banner] button[aria-pressed=false]").first();
    await same("option", ".option", option, [...BOX, "color"]);
    await same("option, its label", "#label", option.locator("span.font-medium"), TEXT);
    await same("option, its circle", ".radio", option.locator("span[aria-hidden]").first(), ["width", "height", "border-top-width", "border-top-color", "background-color"]);
    await same("option, its key", "kbd", option.locator("[data-slot=kbd], kbd"), [...TEXT, "height", "width", "background-color", "border-top-left-radius"]);
    await same("tab", ".tabs [aria-selected=true]", page.locator("[data-active-tab=true]").first(), ["height", "font-size", "font-weight", "line-height", "color", "background-color", "border-top-left-radius", "padding-top"]);
    await page.locator("[data-right-panel-tabbar] button:has(.lucide-plus)").first().click();
    await same("menu", ".menu", page.locator("[data-slot=menu-popup]").first(), ["border-top-left-radius", "border-top-width", "border-top-color"]);
    const entry = page.locator("[data-slot=menu-popup] [role^=menuitem]").first();
    await same("menu, an entry", ".menu button", entry, ["font-size", "line-height", "color", "border-top-left-radius", "padding-left", "padding-top"]);
    expect(problems.join("\n")).toBe("");
  });
  test(`a word to an icon is T3 Code's tooltip, ${scheme}`, async ({ desk, t3, page }) => {
    desk.write("tip", "index.html", `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="display: grid; place-items: center; height: 300px"><button class="ghost square small" aria-label="Look again" data-tip="Look again"><i class="icon-refresh-cw"></i></button></body>`);
    desk.write("tip", "plugin.json", JSON.stringify({ api: 1, title: "Tip", icon: "layers", version: "1", places: { panel: "index.html" } }));
    await t3.entry("tip").click();
    const button = t3.frame("panel", "tip").getByRole("button", { name: "Look again" }), tip = () => button.evaluate((element) => { const own = getComputedStyle(element, "::before"); return Object.fromEntries(["content", "opacity", "fontSize", "lineHeight", "fontWeight", "color", "backgroundColor", "borderTopColor", "borderTopWidth", "borderTopLeftRadius", "paddingLeft", "paddingTop", "width"].map((name) => [name, (own as never)[name]])); });
    expect((await tip()).content).toBe("none");
    await button.hover();
    await expect.poll(async () => (await tip()).opacity).toBe("1");
    await page.evaluate((html) => { const box = Object.assign(document.createElement("div"), { id: "theirs", innerHTML: html }); box.style.cssText = "position: fixed; top: 0; left: 0; z-index: 9999"; document.body.append(box); }, THEIRS.tooltip!);
    const theirs = await page.locator("#theirs > div").evaluate((outer) => { const own = getComputedStyle(outer), inner = getComputedStyle(outer.firstElementChild!); return { fontSize: own.fontSize, lineHeight: own.lineHeight, fontWeight: own.fontWeight, color: own.color, backgroundColor: own.backgroundColor, borderTopColor: own.borderTopColor, borderTopWidth: own.borderTopWidth, borderTopLeftRadius: own.borderTopLeftRadius, paddingLeft: inner.paddingLeft, paddingTop: inner.paddingTop }; });
    expect(await tip()).toMatchObject(theirs);
    await page.screenshot({ path: test.info().outputPath("tip.png") });
  });
  test(`hover and focus look like T3 Code's own, ${scheme}`, async ({ desk, t3, page }) => {
    test.setTimeout(60_000);
    const NAMES = ["button small", "primary", "ghost", "danger", "input", "select", "checkbox", "switch on", "row, two lines", "row, two lines, chosen", "choice", "choice, chosen"], wrap = (parts: Readonly<Record<string, string>>) => NAMES.map((name) => `<div data-part="${name}" style="width: 240px; height: 64px; padding: 6px; font-size: .875rem; line-height: 1.25rem; display: flex; align-items: start">${parts[name]}</div>`).join("");
    desk.write("states", "index.html", `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="padding: 0">${wrap(OURS)}</body>`);
    desk.write("states", "plugin.json", JSON.stringify({ api: 1, title: "States", icon: "layers", version: "1", places: { page: "index.html" } }));
    await t3.entry("states").click({ modifiers: ["ControlOrMeta"] });
    const frame = t3.frame("page", "states"), problems: string[] = [];
    await expect(frame.locator("[data-part=primary] > *")).toBeVisible();
    await page.evaluate((html) => { const box = Object.assign(document.createElement("div"), { id: "theirs", innerHTML: html }); box.style.cssText = "position: fixed; inset: 0 auto 0 0; width: 240px; z-index: 9999; background: var(--background); color: var(--foreground)"; document.body.append(box); }, wrap(THEIRS));
    const seen: Record<string, string[]> = {};
    for (const [root, inner] of [[page.locator("#theirs"), "button, input, [role]"], [frame.locator("body"), "button, input, select"]] as const) for (const name of NAMES) {
      const place = root.locator(`[data-part="${name}"]`), part = place.locator(inner).first();
      await part.hover();
      await page.waitForTimeout(230);
      (seen[`${name}, hover`] ??= []).push(await pictureOf(place));
      await page.mouse.move(1000, 850);
      await part.evaluate((element) => (element as HTMLElement).focus({ focusVisible: true } as FocusOptions));
      await page.waitForTimeout(230);
      (seen[`${name}, focus`] ??= []).push(await pictureOf(place));
      await part.evaluate((element) => (element as HTMLElement).blur());
    }
    for (const [name, [theirs, ours]] of Object.entries(seen)) { const points = await pointsApart(page, theirs!, ours!); if (points > 110) problems.push(`${name}: ${points} points differ`); }
    if (process.env.CHECK_KIT_PICTURES) { const fs = await import("node:fs"); fs.mkdirSync(process.env.CHECK_KIT_PICTURES, { recursive: true }); fs.writeFileSync(`${process.env.CHECK_KIT_PICTURES}/${scheme}-states.json`, JSON.stringify(seen)); }
    expect(problems.join("\n")).toBe("");
  });
});
