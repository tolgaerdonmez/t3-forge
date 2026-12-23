/** Measures a part of the kit and T3 Code's own the same way. */
import type { Locator, Page } from "@playwright/test";

export const LOOK = ["width", "height", "font-size", "font-weight", "line-height", "font-family", "color", "background-color", "border-top-width", "border-top-color", "border-top-left-radius", "padding-left", "padding-top", "gap", "opacity"];
export const stylesOf = (part: Locator, names: readonly string[] = LOOK): Promise<Record<string, string>> => part.evaluate((element, names) => {
  const own = getComputedStyle(element), paint = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
  // One way to write a color, however it was made.
  const color = (value: string) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = value; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data].map((one) => Math.round(one / 4) * 4).join(" "); };
  const flat = own.borderTopWidth === "0px", round = parseFloat(own.borderTopLeftRadius) * (own.borderTopLeftRadius.endsWith("%") ? element.clientHeight / 100 : 1) >= element.clientHeight / 2;
  return Object.fromEntries(names.filter((name) => !(flat && name === "border-top-color")).map((name) => { const value = own.getPropertyValue(name); return [name, name === "border-top-left-radius" && round ? "round" : name.endsWith("color") ? color(value) : /^[\d.]+px$/.test(value) ? `${Math.round(parseFloat(value) * 2) / 2}px` : value]; }));
}, names as string[]);
export const pictureOf = async (part: Locator) => (await part.screenshot({ animations: "disabled" })).toString("base64");
/** How many points differ, more than a light smoothing of an edge does. */
export const pointsApart = (page: Page, a: string, b: string) => page.evaluate(async ([a, b]) => {
  const read = async (picture: string) => { const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (char) => char.charCodeAt(0))])), canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!; canvas.drawImage(bitmap, 0, 0); return canvas.getImageData(0, 0, bitmap.width, bitmap.height); };
  const [one, two] = await Promise.all([read(a!), read(b!)]);
  if (one.width !== two.width || one.height !== two.height) return Infinity;
  let count = 0;
  for (let at = 0; at < one.data.length; at += 4) if (Math.max(...[0, 1, 2].map((part) => Math.abs(one.data[at + part]! - two.data[at + part]!))) > 24) count += 1;
  return count;
}, [a, b] as const);
/** What differs, in words. */
export const differs = (name: string, ours: Record<string, string>, theirs: Record<string, string>, skip: (style: string) => boolean = () => false) => {
  const other = Object.keys(theirs).filter((style) => !skip(style) && ours[style] !== theirs[style]);
  return other.length > 0 ? [`${name}: ${other.map((style) => `${style} ${ours[style]}, T3 Code ${theirs[style]}`).join("; ")}`] : [];
};
