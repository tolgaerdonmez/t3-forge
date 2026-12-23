/**
 * Every part of @base.css against T3 Code's real component: same size, letters and colors, and the same picture.
 * Both stand in T3 Code's page, ours in a plugin's frame with what the host hands it. A T3 Code that changes its look fails here.
 */
import fs from "node:fs";
import type { Locator } from "@playwright/test";
import { expect, test, world } from "../support/desk.ts";
import { THEMES } from "../../cli/stand/stand.ts";
import { OURS } from "./kit/ours.ts";
import { theirParts } from "./kit/theirs.ts";

let THEIRS: Record<string, string> = {};
test.beforeAll(async () => { test.setTimeout(60_000); THEIRS = await theirParts(world().checkout); });
test.use({ plugins: [], deviceScaleFactor: 2, contextOptions: { reducedMotion: "reduce" } });

const LOOK = ["width", "height", "font-size", "font-weight", "line-height", "font-family", "color", "background-color", "border-top-width", "border-top-color", "border-top-left-radius", "padding-left", "padding-top", "gap", "opacity"];
/** Only what is written down here: the browser draws it another way, and it looks the same. */
const APART: Record<string, readonly string[]> = {
  // T3 Code's field is a frame around a field.
  input: ["height", "padding-left", "padding-top", "line-height"], "input small": ["height", "padding-left", "padding-top", "line-height"], textarea: ["height", "padding-left", "padding-top"],
  // And its mark lies over the box.
  "checkbox on": ["background-color", "border-top-color"], "radio on": ["background-color", "border-top-color"],
};
/** Nothing to read in it, or in boxes of its own: there the picture tells. */
const TEXTLESS = /^(checkbox|radio|switch|skeleton|square|segmented|card|empty|notice)/, OF_TEXT = ["font-size", "font-weight", "line-height", "font-family", "color", "gap", "padding-left", "padding-top"];
/** As wide as their place. */
const WIDE = /^(card|empty|notice)/;
const stylesOf = (part: Locator): Promise<Record<string, string>> => part.evaluate((element, names) => {
    const own = getComputedStyle(element), paint = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
    // One way to write a color, however it was made.
    const color = (value: string) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = value; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data].map((one) => Math.round(one / 4) * 4).join(" "); };
    const flat = own.borderTopWidth === "0px", round = parseFloat(own.borderTopLeftRadius) * (own.borderTopLeftRadius.endsWith("%") ? element.clientHeight / 100 : 1) >= element.clientHeight / 2;
    return Object.fromEntries(names.filter((name) => !(flat && name === "border-top-color")).map((name) => { const value = own.getPropertyValue(name); return [name, name === "border-top-left-radius" && round ? "round" : name.endsWith("color") ? color(value) : /^[\d.]+px$/.test(value) ? `${Math.round(parseFloat(value) * 2) / 2}px` : value]; }));
  }, LOOK);
const pictureOf = async (part: Locator) => (await part.screenshot({ animations: "disabled" })).toString("base64");
/** How many points differ, more than a light smoothing of an edge does. */
const apart = (page: import("@playwright/test").Page, a: string, b: string) => page.evaluate(async ([a, b]) => {
  const read = async (picture: string) => { const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (char) => char.charCodeAt(0))])), canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!; canvas.drawImage(bitmap, 0, 0); return canvas.getImageData(0, 0, bitmap.width, bitmap.height); };
  const [one, two] = await Promise.all([read(a!), read(b!)]);
  if (one.width !== two.width || one.height !== two.height) return Infinity;
  let count = 0;
  for (let at = 0; at < one.data.length; at += 4) if (Math.max(...[0, 1, 2].map((part) => Math.abs(one.data[at + part]! - two.data[at + part]!))) > 24) count += 1;
  return count;
}, [a, b] as const);

/** An icon's edges differ this much between a drawing and a mask of it. Nobody sees it. */
const SMOOTHING = 110;
const wrapped = (parts: Readonly<Record<string, string>>) => Object.entries(parts).map(([name, html]) => `<div data-part="${name}" style="width: 320px; min-height: 44px; padding: 6px; font-size: .875rem; line-height: 1.25rem; display: ${WIDE.test(name) ? "flow-root" : "flex; align-items: start"}">${html}</div>`).join("");
const PLACES = { desktop: { width: 1280, height: 860 }, phone: { width: 390, height: 860 } } as const;
for (const scheme of ["light", "dark"] as const) for (const [place, viewport] of Object.entries(PLACES))
  test(`the kit is T3 Code's own look, ${scheme}, ${place}`, async ({ desk, t3, page }) => {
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
    if (place === "desktop") {
      const real = await frame.locator("html").evaluate((html) => Object.fromEntries([...(html as HTMLElement).style].filter((name) => name.startsWith("--")).map((name) => [name, (html as HTMLElement).style.getPropertyValue(name)])));
      if (process.env.CHECK_KIT_THEMES) fs.writeFileSync(`${process.env.CHECK_KIT_THEMES}/${scheme}.json`, JSON.stringify(real));
      else if (JSON.stringify(real) !== JSON.stringify(THEMES[scheme].variables)) problems.push(`cli/stand/themes.json is no longer what T3 Code has in ${scheme}`);
    }
    const pairs: Record<string, [string, string]> = {}, names = Object.keys(OURS), real = (name: string) => page.locator(`#theirs [data-part="${name}"]`);
    for (const name of names) pairs[name] = [await pictureOf(real(name)), ""];
    await page.locator("#theirs").evaluate((box) => { (box as HTMLElement).style.visibility = "hidden"; });
    for (const name of names) {
      const wrap = frame.locator(`[data-part="${name}"]`), ours = await stylesOf(wrap.locator("> *").first()), theirs = await stylesOf(real(name).locator(name.startsWith("radio") ? "[role=radio]" : "> *").first());
      pairs[name]![1] = await pictureOf(wrap);
      const other = LOOK.filter((style) => !APART[name]?.includes(style) && !(TEXTLESS.test(name) && OF_TEXT.includes(style)) && ours[style] !== theirs[style]);
      if (other.length > 0) problems.push(`${name}: ${other.map((style) => `${style} ${ours[style]}, T3 Code ${theirs[style]}`).join("; ")}`);
      const points = await apart(page, ...pairs[name]!);
      if (points > SMOOTHING) problems.push(`${name}: ${points} points of the picture differ`);
    }
    if (process.env.DEBUG_INPUT) for (const l of [real("input").locator("input"), frame.locator("[data-part=input] input")]) console.log(await l.evaluate((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(), p = e.parentElement!.getBoundingClientRect(); return JSON.stringify([s.lineHeight, s.fontSize, s.height, s.paddingTop, s.borderTopWidth, s.display, s.boxSizing, r.top - p.top, r.height, s.fontFamily, s.verticalAlign, getComputedStyle(e, "::placeholder").lineHeight]); }));
    if (process.env.CHECK_KIT_PICTURES) { fs.mkdirSync(process.env.CHECK_KIT_PICTURES, { recursive: true }); fs.writeFileSync(`${process.env.CHECK_KIT_PICTURES}/${scheme}-${place}.json`, JSON.stringify(pairs)); }
    expect(problems.join("\n")).toBe("");
  });
