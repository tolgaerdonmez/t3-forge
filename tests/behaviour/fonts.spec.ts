/** Where a computer lacks Apple's font, T3 Code writes with the one it brings along. A mod's page then does, too. */
import { expect, test } from "../support/desk.ts";

test.use({ mods: [] });
const TEXT = "Settle the thread, ışık";
for (const [what, stack] of [["T3 Code's own font reaches a mod's page", '"Inter Variable", sans-serif'], ["a font of the computer needs no file", "monospace"]] as const)
  test(what, async ({ desk, t3, page }) => {
    await page.evaluate((stack) => document.documentElement.style.setProperty("--font-sans", stack), stack);
    desk.write("letters", "index.html", `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><span id="text">${TEXT}</span>`);
    desk.write("letters", "mod.json", JSON.stringify({ api: 1, title: "Letters", icon: "layers", version: "1", places: { panel: "index.html" } }));
    await t3.entry("letters").click();
    const text = t3.frame("panel", "letters").locator("#text"), width = (element: Element) => element.getBoundingClientRect().width;
    await expect(text).toBeVisible();
    const theirs = await page.evaluate(async ([text, stack]) => {
      await document.fonts.load(`14px ${stack}`, text);
      const span = Object.assign(document.createElement("span"), { textContent: text });
      span.style.cssText = "position: fixed; font: 14px/20px var(--font-sans); white-space: nowrap";
      document.body.append(span);
      const { width } = span.getBoundingClientRect();
      span.remove();
      return width;
    }, [TEXT, stack] as const);
    await expect.poll(() => text.evaluate(width)).toBeCloseTo(theirs, 0);
    const faces = await text.evaluate(() => [...document.fonts].map((face) => `${face.family.replaceAll('"', "")} ${face.status}`));
    if (stack === "monospace") expect(faces).toEqual([]);
    else expect(faces.length).toBeGreaterThan(0);
  });
