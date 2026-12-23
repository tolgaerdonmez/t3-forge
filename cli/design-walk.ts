/**
 * Walks through everything a page has to press or scroll, as a reader does: under the pointer, with the focus, chosen, and beside its neighbours.
 * What it sees there has to be what T3 Code's own parts show. Those are @base.css's, which tests/looks holds against the real ones.
 */
import fs from "node:fs";
import path from "node:path";
import type { Browser, FrameLocator, Page } from "@playwright/test";
import { iconStyles } from "../shared/icons.ts";
import { ROOT } from "./run.ts";

/** Every part that can be pressed, at rest and chosen. The only looks a plugin's own things may take on. */
const PARTS = [
  ...["", "primary", "ghost", "danger", "primary danger", "link"].map((kind) => `<button class="${kind}">A</button>`), `<button class="ghost" aria-pressed="true">A</button>`,
  ...["option", "choice", "row"].flatMap((kind) => ["false", "true"].map((on) => `<button class="${kind}" ${kind === "row" ? "aria-current" : "aria-pressed"}="${on}">A</button>`)),
  ...["false", "true"].map((on) => `<button class="row" aria-current="${on}"><span>A<small>B</small></span></button>`),
  ...["tabs", "segmented"].map((kind) => `<div class="${kind}"><button aria-pressed="true">A</button><button aria-pressed="false">B</button></div>`),
  `<div class="menu"><button>A</button><button class="danger">B</button></div>`, `<input><input class="switch" type="checkbox"><input class="switch" type="checkbox" checked><input type="checkbox"><input type="checkbox" checked><input type="radio">`,
  `<textarea></textarea><select><option>A</option></select><select class="ghost"><option>A</option></select><details><summary>A</summary></details><a href="#">A</a><div tabindex="0">A</div>`,
].join("");
const WHAT = "button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=option], [role=tab], [role=radio], [tabindex='0']";

interface Seen { readonly at: string; readonly name: string; readonly fill: string; readonly ring: string; readonly line: string; readonly text: string; readonly corner: number; readonly cursor: string; readonly chosen: boolean; readonly field: boolean; /** A color to choose, a face: `style="--tint: …"`. */ readonly tinted: boolean }
/** Runs in the page. */
const read = (target: Element): Omit<Seen, "at"> => {
  const own = getComputedStyle(target), words = (target.getAttribute("aria-label") ?? target.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24), unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
  return {
    name: `<${target.tagName.toLowerCase()}${target.classList.length > 0 ? ` class="${target.classList}"` : ""}> ${words}`.trim(),
    fill: own.backgroundColor, ring: `${own.outlineStyle === "none" ? "" : `${own.outlineWidth} ${own.outlineColor}`} ${own.boxShadow}`, line: own.borderTopWidth === "0px" ? "" : own.borderTopColor, text: `${own.color} ${own.textDecorationLine} ${own.textDecorationLine === "none" ? "" : own.textDecorationColor}`,
    corner: Math.round((parseFloat(own.borderTopLeftRadius) / unit) * 10) / 10, cursor: own.cursor,
    chosen: ["aria-pressed", "aria-selected", "aria-checked", "aria-current"].some((one) => !["false", null].includes(target.getAttribute(one))), field: target.matches("input, textarea, select"), tinted: (target.getAttribute("style") ?? "").includes("--"),
  };
};
/** One of each kind, in each state it is drawn in. */
async function mark(root: FrameLocator | Page, most: number): Promise<number> {
  return root.locator("html").evaluate((html, [what, most]) => {
    // What fades would be read half way.
    const still = document.createElement("style");
    still.textContent = "*, ::before, ::after { transition: none !important; animation: none !important; }";
    document.head.append(still);
    const kinds = new Set<string>();
    let count = 0;
    for (const target of html.querySelectorAll<HTMLElement>(what as string)) {
      const box = target.getBoundingClientRect(), own = getComputedStyle(target);
      if (box.width < 2 || box.height < 2 || own.visibility === "hidden" || own.opacity === "0" || target.closest("[inert]") || (target as HTMLButtonElement).disabled) continue;
      const kind = [target.tagName, (target as HTMLInputElement).type, (target as HTMLInputElement).checked, target.className, target.parentElement?.className, ...["aria-pressed", "aria-selected", "aria-checked", "aria-current"].map((name) => target.getAttribute(name))].join("|");
      if (kinds.has(kind) || count >= (most as number)) continue;
      kinds.add(kind);
      target.dataset.walk = String(count++);
    }
    return count;
  }, [WHAT, most] as const);
}
async function states(page: Page, root: FrameLocator | Page, most: number): Promise<{ rest: Seen; hover: Seen | null; focus: Seen | null }[]> {
  const seen: { rest: Seen; hover: Seen | null; focus: Seen | null }[] = [], count = await mark(root, most);
  for (let at = 0; at < count; at++) {
    const part = root.locator(`[data-walk="${at}"]`), look = async () => ({ at: String(at), ...(await part.evaluate(read, undefined, { timeout: 1000 })) });
    try {
      await page.mouse.move(0, 0);
      const rest = await look(), over = await part.hover({ timeout: 700 }).then(() => true, () => false), hover = over ? await look() : null;
      await page.mouse.move(0, 0);
      const has = await part.evaluate((element) => { (element as HTMLElement).focus({ preventScroll: true, focusVisible: true } as FocusOptions); return element.matches(":focus-visible"); });
      seen.push({ rest, hover, focus: has ? await look() : null });
      await part.evaluate((element) => (element as HTMLElement).blur());
    } catch { /* The page drew it anew meanwhile. */ }
  }
  return seen;
}

export interface Allowed { readonly fills: ReadonlySet<string>; readonly rings: ReadonlySet<string>; readonly corners: ReadonlySet<number> }
/** @base.css as a page gets it, with its icons. */
const kitStyles = () => fs.readFileSync(path.join(ROOT, "api/base.css"), "utf8").replace(/@import[^;]*;/, `@layer t3 { ${iconStyles(JSON.parse(fs.readFileSync(path.join(ROOT, "shared/icons.json"), "utf8")) as Record<string, string>)} }`);
/** What T3 Code's own parts look like with these colors. */
export async function allowedLooks(browser: Browser, variables: Readonly<Record<string, string>>, theme: "light" | "dark"): Promise<Allowed> {
  const page = await browser.newPage({ colorScheme: theme });
  try {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${kitStyles()}</style><body>${PARTS}</body>`);
    await page.evaluate(([variables, dark]) => {
      const html = document.documentElement;
      for (const [name, value] of Object.entries(variables)) html.style.setProperty(name, value);
      html.toggleAttribute("data-dark", dark); html.style.colorScheme = dark ? "dark" : "light";
    }, [variables, theme === "dark"] as const);
    const all = await states(page, page, 200), every = all.flatMap(({ rest, hover, focus }) => [rest, hover, focus]).filter((one) => one !== null);
    return { fills: new Set(every.map((one) => one.fill)), rings: new Set(all.flatMap(({ focus }) => (focus ? [focus.ring] : []))), corners: new Set(every.map((one) => one.corner)) };
  } finally { await page.close(); }
}

/** Every mistake once, with one example. */
export async function walk(page: Page, frame: FrameLocator, allowed: Allowed): Promise<string[]> {
  const found = new Map<string, string>(), warn = (what: string, where: string) => { if (!found.has(what)) found.set(what, where); };
  const all = await states(page, frame, 60);
  for (const { rest, hover, focus } of all) {
    if (hover && !rest.tinted && hover.fill !== rest.fill && !allowed.fills.has(hover.fill)) warn("under the pointer it takes a color that none of T3 Code's parts takes. Use a part of @base.css, or its color", rest.name);
    // What is dragged, and a line that unfolds, only has another pointer, as in T3 Code.
    if (hover && !rest.field && !rest.tinted && !rest.chosen && rest.cursor !== "grab" && !rest.name.startsWith("<summary") && [hover.fill, hover.line, hover.text, hover.ring].join() === [rest.fill, rest.line, rest.text, rest.ring].join()) warn("nothing changes under the pointer", rest.name);
    if (rest.chosen && !rest.tinted && rest.fill !== "rgba(0, 0, 0, 0)" && !allowed.fills.has(rest.fill)) warn("what is chosen has a color that none of T3 Code's parts has", rest.name);
    if (focus && !rest.tinted && focus.ring !== rest.ring && !allowed.rings.has(focus.ring)) warn("a focus ring of its own. @base.css has T3 Code's, and gives it to everything that can be pressed", rest.name);
    if (!rest.field && ["default", "auto", "text"].includes(rest.cursor)) warn(`the pointer stays ${rest.cursor === "auto" ? "an arrow" : `"${rest.cursor}"`} on what can be pressed`, rest.name);
    if (![...allowed.corners].some((corner) => Math.abs(corner - rest.corner) < 0.6) && rest.corner < 40) warn(`a corner of ${rest.corner}px. T3 Code's parts have ${[...allowed.corners].filter((corner) => corner < 40).sort((a, b) => a - b).join(", ")}`, rest.name);
  }
  const hovers = Object.fromEntries(all.map(({ rest, hover }) => [rest.at, (hover ?? rest).fill]));
  for (const [what, where] of await frame.locator("html").evaluate(neighbours, [WHAT, hovers] as const)) warn(what, where);
  for (const [what, where] of await frame.locator("html").evaluate(boxes, WHAT)) warn(what, where);
  return [...found].map(([what, where]) => `${what} (${where})`);
}
/** Runs in the page: things to press under each other, of which one is colored while the one beside it is under the pointer. */
const neighbours = (html: Element, [what, hovers]: readonly [string, Record<string, string>]): [string, string][] => {
  const unit = parseFloat(getComputedStyle(html).fontSize) / 16, clear = (fill: string) => fill === "rgba(0, 0, 0, 0)", isChosen = (one: Element) => ["aria-pressed", "aria-selected", "aria-checked", "aria-current"].some((name) => !["false", null].includes(one.getAttribute(name)));
  const kindOf = (one: Element) => `${one.tagName}.${one.className}`, colored = new Set([...html.querySelectorAll<HTMLElement>("[data-walk]")].filter((one) => !clear(hovers[one.dataset.walk!] ?? "rgba(0, 0, 0, 0)")).map(kindOf));
  const seen = [...html.querySelectorAll<HTMLElement>(what)].map((one) => ({ one, box: one.getBoundingClientRect() })).filter(({ one, box }) => box.width > 1 && box.height > 1 && getComputedStyle(one).visibility !== "hidden" && !one.closest(".segmented"));
  const chosen = seen.filter(({ one }) => isChosen(one) && !clear(getComputedStyle(one).backgroundColor)), found: [string, string][] = [];
  for (const { one, box } of chosen) for (const other of seen) {
    if (other.one === one || one.contains(other.one) || other.one.contains(one) || !colored.has(kindOf(other.one))) continue;
    // A button lying in the corner of a card isn't beside it.
    if (other.box.left >= box.left && other.box.right <= box.right && other.box.top >= box.top && other.box.bottom <= box.bottom) continue;
    const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left), down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
    const gap = across > Math.min(box.width, other.box.width) * 0.6 ? Math.max(other.box.top - box.bottom, box.top - other.box.bottom) : down > Math.min(box.height, other.box.height) * 0.6 ? Math.max(other.box.left - box.right, box.left - other.box.right) : Infinity;
    if (gap < 3.5 * unit) found.push([`what is chosen and what is under the pointer run together: ${Math.round(gap * 10) / 10}px between them, T3 Code has 4. Put them into <ul class="rows">`, `<${one.tagName.toLowerCase()} class="${one.className}"> ${(one.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24)}`]);
  }
  return found;
};
/** Runs in the page: the focus on a whole box, as a script or a click in it gives it; and the bar it scrolls with. */
const boxes = (html: Element, what: string): [string, string][] => {
  const found: [string, string][] = [], before = document.activeElement as HTMLElement | null;
  for (const box of [document.body, ...document.body.querySelectorAll<HTMLElement>("*")]) {
    const own = getComputedStyle(box), scrolls = /auto|scroll/.test(`${own.overflowX} ${own.overflowY}`), name = `<${box.tagName.toLowerCase()}${box.id ? ` id="${box.id}"` : ""}${box.className ? ` class="${box.className}"` : ""}>`;
    if (box.matches(what) || !box.getClientRects().length) continue;
    const bar = getComputedStyle(box, "::-webkit-scrollbar").width;
    if (scrolls && own.scrollbarWidth !== "none" && (own.scrollbarWidth !== "auto" || own.scrollbarColor !== "auto" || !["6px", "auto", "0px"].includes(bar))) found.push([`a scroll bar of its own (${own.scrollbarWidth}, ${bar}). T3 Code's is 6px, and @base.css has it`, name]);
    if (!(box.matches("[tabindex='-1']") && !box.hasAttribute("role")) && !(scrolls && box.querySelector(what))) continue;
    before?.blur();
    const plain = [own.outlineStyle, own.boxShadow].join();
    box.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    if (document.activeElement === box && [own.outlineStyle, own.boxShadow].join() !== plain) found.push(["a ring around a whole box, in which other things are pressed. T3 Code frames only what is pressed next", name]);
    box.blur();
  }
  before?.focus?.({ preventScroll: true });
  return found;
};
