/**
 * Every part of @base.css against T3 Code's real component: same size, letters and colors, and the same picture.
 * Both stand in T3 Code's page, ours in a plugin's frame with what the host hands it. A T3 Code that changes its look fails here.
 */
import fs from "node:fs";
import { expect, test, world } from "../support/desk.ts";
import { THEMES } from "../../cli/stand/stand.ts";
import { differs, pictureOf, pointsApart, stylesOf } from "./kit/compare.ts";
import { OURS } from "./kit/ours.ts";
import { theirParts } from "./kit/theirs.ts";

let THEIRS: Record<string, string> = {};
test.beforeAll(async () => { test.setTimeout(60_000); THEIRS = await theirParts(world().checkout); });
test.use({ plugins: [], deviceScaleFactor: 2, contextOptions: { reducedMotion: "reduce" } });

/** Only what is written down here: the browser draws it another way, and it looks the same. */
const APART: Record<string, readonly string[]> = {
  // T3 Code's field is a frame around a field.
  input: ["height", "padding-left", "padding-top", "line-height"], "input small": ["height", "padding-left", "padding-top", "line-height"], textarea: ["height", "padding-left", "padding-top"],
  // Its keys stand in a box of their own.
  keys: ["gap"],
  // And its mark lies over the box.
  "checkbox on": ["background-color", "border-top-color"], "radio on": ["background-color", "border-top-color"],
};
/** Nothing to read in it, or in boxes of its own: there the picture tells. */
const TEXTLESS = /^(checkbox|radio|switch|skeleton|square|segmented|card|empty|notice)/, OF_TEXT = ["font-size", "font-weight", "line-height", "font-family", "color", "gap", "padding-left", "padding-top"];
/** As wide as their place. */
const WIDE = /^(card|empty|notice)/;
/** An icon's edges differ this much between a drawing and a mask of it. Nobody sees it. The empty state has turned cards, too, and the rows are two with an icon each. */
const SMOOTHING = (name: string) => (name === "empty" ? 450 : name === "rows" ? 2 * 110 : 110);
const wrapped = (parts: Readonly<Record<string, string>>) => Object.entries(parts).map(([name, html]) => `<div data-part="${name}" style="width: 320px; min-height: 44px; padding: 6px; font-size: .875rem; line-height: 1.25rem; display: ${WIDE.test(name) ? "flow-root" : "flex; align-items: start"}">${html}</div>`).join("");
const PLACES = { desktop: { width: 1280, height: 860 }, phone: { width: 390, height: 860 } } as const;
for (const scheme of ["light", "dark"] as const) for (const [place, viewport] of Object.entries(PLACES)) for (const half of [0, 1])
  test(`the kit is T3 Code's own look, ${scheme}, ${place}, ${half + 1} of 2`, async ({ desk, t3, page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    desk.write("kit", "index.html", `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><body style="padding: 0">${wrapped(OURS)}</body>`);
    desk.write("kit", "plugin.json", JSON.stringify({ api: 1, title: "Kit", icon: "layers", version: "1", places: { page: "index.html" } }));
    if (place === "phone") await page.getByRole("button", { name: /sidebar/i }).first().click();
    await t3.entry("kit").click({ modifiers: ["ControlOrMeta"] });
    const frame = t3.frame("page", "kit"), problems: string[] = [];
    await expect(frame.locator("[data-part=button] > *")).toBeVisible();
    await page.evaluate((html) => { const box = Object.assign(document.createElement("div"), { id: "theirs", innerHTML: html }); box.style.cssText = "position: fixed; inset: 0 auto 0 0; width: 330px; overflow: auto; z-index: 9999; background: var(--background); color: var(--foreground)"; document.body.append(box); }, wrapped(THEIRS));
    // `check my-plugin` shows plugins in these.
    if (place === "desktop" && half === 0) {
      const real = await frame.locator("html").evaluate((html) => Object.fromEntries([...(html as HTMLElement).style].filter((name) => name.startsWith("--")).map((name) => [name, (html as HTMLElement).style.getPropertyValue(name)])));
      if (process.env.CHECK_KIT_THEMES) fs.writeFileSync(`${process.env.CHECK_KIT_THEMES}/${scheme}.json`, JSON.stringify(real));
      else if (JSON.stringify(real) !== JSON.stringify(THEMES[scheme].variables)) problems.push(`cli/stand/themes.json is no longer what T3 Code has in ${scheme}`);
    }
    // The press above left the pointer on a part.
    await page.mouse.move(viewport.width - 1, 1);
    const pairs: Record<string, [string, string]> = {}, every = Object.keys(OURS), names = every.filter((_, index) => index < every.length / 2 === (half === 0)), real = (name: string) => page.locator(`#theirs [data-part="${name}"]`);
    for (const name of names) pairs[name] = [await pictureOf(real(name)), ""];
    await page.locator("#theirs").evaluate((box) => { (box as HTMLElement).style.visibility = "hidden"; });
    for (const name of names) {
      const wrap = frame.locator(`[data-part="${name}"]`), ours = await stylesOf(wrap.locator("> *").first()), theirs = await stylesOf(real(name).locator(name.startsWith("radio") ? "[role=radio]" : "> *").first());
      pairs[name]![1] = await pictureOf(wrap);
      problems.push(...differs(name, ours, theirs, (style) => APART[name]?.includes(style) || (TEXTLESS.test(name) && OF_TEXT.includes(style))));
      const points = await pointsApart(page, ...pairs[name]!);
      if (points > SMOOTHING(name)) problems.push(`${name}: ${points} points of the picture differ`);
    }
    if (process.env.CHECK_KIT_PICTURES) { fs.mkdirSync(process.env.CHECK_KIT_PICTURES, { recursive: true }); fs.writeFileSync(`${process.env.CHECK_KIT_PICTURES}/${scheme}-${place}-${half + 1}.json`, JSON.stringify(pairs)); }
    expect(problems.join("\n")).toBe("");
  });
