/** A plugin's markup inside T3 Code's own page. No code gets in, and nothing in it can call another address. */
import createDOMPurify from "dompurify";
import { useEffect, useRef } from "react";
import { useList } from "./state.ts";

// An own instance: hooks on the shared one would change how T3 Code cleans its messages.
const purify = createDOMPurify(window);
const LOADS = new Set(["src", "href", "xlink:href", "background", "poster", "action", "formaction", "data"]);
purify.addHook("uponSanitizeAttribute", (_node, attribute) => {
  const value = attribute.attrValue.trim();
  if (LOADS.has(attribute.attrName) ? !/^(data:image\/|#)/i.test(value) : /\\|image-set|src\(|url\((?!\s*["']?#)/i.test(value) && !attribute.attrName.startsWith("data-") && attribute.attrName !== "title") attribute.keepAttr = false;
});
const markups = new Map<string, string>();
function cleanMarkup(html: string) {
  const known = markups.get(html);
  if (known !== undefined) return known;
  if (markups.size > 2000) markups.clear();
  const safe = purify.sanitize(html, { FORBID_TAGS: ["style", "form", "iframe", "a", "audio", "video"], FORBID_ATTR: ["id", "srcset", "ping"] });
  markups.set(html, safe);
  return safe;
}

const sheets = new Map<string, CSSStyleSheet>();
/** Drops every rule that would load something. The browser has read the rules by then, so other spellings don't help. */
function cleanSheet(css: string) {
  const known = sheets.get(css);
  if (known) return known;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  for (let index = sheet.cssRules.length - 1; index >= 0; index--)
    if (/\\|@import|image-set|src\(|url\((?!\s*["']?(data:|#))/i.test(sheet.cssRules[index]!.cssText)) sheet.deleteRule(index);
  sheets.clear();
  sheets.set(css, sheet);
  return sheet;
}
const base = new CSSStyleSheet();
base.replaceSync(":host { display: block; contain: content; }");

export function Markup({ html }: { html: string }) {
  const { css } = useList();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [base, cleanSheet(css)];
    root.innerHTML = cleanMarkup(html);
  }, [html, css]);
  return <div ref={host} data-plugin-markup="" />;
}
