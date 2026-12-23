/** T3 Code brings its own font along for computers without Apple's. A mod's page can't load it from here, so it gets the files. */
import type { Font } from "../shared/protocol.ts";

/** Also what a mod may write when T3 Code itself doesn't at the moment, such as ş. */
const LETTERS = "aş";
const nameOf = (family: string) => family.trim().replace(/^["']|["']$/g, "");
function* fontRules(rules: CSSRuleList, base: string): Generator<{ readonly rule: CSSFontFaceRule; readonly base: string }> {
  for (const rule of rules) {
    if (rule instanceof CSSFontFaceRule) yield { rule, base };
    else if (rule instanceof CSSGroupingRule) yield* fontRules(rule.cssRules, base);
  }
}
const keyOf = (family: string, range: string) => `${nameOf(family)} ${range.replace(/\s/g, "").toUpperCase()}`;

const files = new Map<string, Promise<ArrayBuffer>>();
/** Empty where T3 Code writes with a font of the computer. */
export async function fontsInUse(): Promise<readonly Font[]> {
  await document.fonts.ready;
  const root = getComputedStyle(document.documentElement), named = new Set(["--font-sans", "--font-mono"].flatMap((name) => root.getPropertyValue(name).split(",")).map(nameOf));
  const loaded = () => [...document.fonts].filter((face) => face.status === "loaded" && named.has(nameOf(face.family)));
  await Promise.all([...new Set(loaded().map((face) => nameOf(face.family)))].map((family) => document.fonts.load(`1em "${family}"`, LETTERS)));
  const wanted = new Set(loaded().map((face) => keyOf(face.family, face.unicodeRange))), fonts: Promise<Font>[] = [];
  for (const sheet of wanted.size > 0 ? document.styleSheets : []) {
    let rules: CSSRuleList;
    // One from another address keeps its rules to itself.
    try { rules = sheet.cssRules; } catch { continue; }
    for (const { rule: { style }, base } of fontRules(rules, sheet.href ?? document.baseURI)) {
      const value = (name: string) => style.getPropertyValue(name), key = keyOf(value("font-family"), value("unicode-range") || "U+0-10FFFF"), url = /url\(["']?([^"')]+)["']?\)/.exec(value("src"))?.[1];
      if (!wanted.has(key) || !url) continue;
      const address = new URL(url, base).href;
      if (!files.has(address)) files.set(address, fetch(address).then((response) => { if (!response.ok) throw new Error(`${response.status}`); return response.arrayBuffer(); }));
      fonts.push(files.get(address)!.then((data) => ({ family: nameOf(value("font-family")), data, weight: value("font-weight") || "normal", style: value("font-style") || "normal", unicodeRange: value("unicode-range") || "U+0-10FFFF" }), (error) => { files.delete(address); throw error; }));
    }
  }
  // Without one of them the page still has the computer's font.
  return (await Promise.allSettled(fonts)).flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
}
