/** A plugin's markup inside T3 Code's own page. No code gets in, and nothing in it can call another address. */
import createDOMPurify from "dompurify";
import { type ReactNode, useEffect, useRef } from "react";
import { PARTS } from "../../shared/protocol.ts";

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
  const safe = purify.sanitize(html, { FORBID_TAGS: ["slot", "style", "form", "iframe", "a", "audio", "video"], FORBID_ATTR: ["id", "srcset", "ping"] });
  markups.set(html, safe);
  return safe;
}

/** A style sheet belongs to the document it was made for. A thread's own window has another one. */
const documents = new WeakMap<Document, { readonly base: CSSStyleSheet; readonly sheets: Map<string, CSSStyleSheet> }>();
function sheetsOf(at: Document) {
  const known = documents.get(at);
  if (known) return known;
  const base = new (at.defaultView ?? window).CSSStyleSheet();
  // T3 Code fades a row away as a copy, and a copy has no shadow tree: what stands in slots would lie there loose. So it shows only in one.
  base.replaceSync(":host { display: block; } ::slotted([slot]) { display: contents !important; }");
  const own = { base, sheets: new Map<string, CSSStyleSheet>() };
  documents.set(at, own);
  return own;
}
/** Drops every rule that would load something. The browser has read the rules by then, so other spellings don't help. */
function cleanSheet(css: string, at: Document) {
  const { sheets } = sheetsOf(at), known = sheets.get(css);
  if (known) return known;
  const sheet = new (at.defaultView ?? window).CSSStyleSheet();
  sheet.replaceSync(css);
  for (let index = sheet.cssRules.length - 1; index >= 0; index--)
    if (/\\|@import|image-set|src\(|url\((?!\s*["']?(data:|#))/i.test(sheet.cssRules[index]!.cssText)) sheet.deleteRule(index);
  if (sheets.size > 20) sheets.clear();
  sheets.set(css, sheet);
  return sheet;
}

export type Part = (typeof PARTS)[number];
const slotOf = (part: Part) => `t3-${part}`;
/** T3 Code's own parts come in through slots: the plugin says where, and what stands there without them. */
function openSlots(root: DocumentFragment) {
  for (const part of PARTS) {
    const place = root.querySelector(`[data-t3="${part}"]`);
    if (!place) continue;
    const slot = document.createElement("slot");
    slot.name = slotOf(part);
    slot.append(...place.childNodes);
    place.append(slot);
  }
}
/** Only what the plugin asked for is drawn. */
export const asksFor = (html: string, part: Part) => html.includes(`data-t3="${part}"`);

/** Changes what is there instead of building it again: while agents work a row changes often, and a click is lost when the element under it goes away. */
function morph(from: ParentNode & Node, to: ParentNode & Node) {
  const next = [...to.childNodes];
  while (from.childNodes.length > next.length) from.lastChild!.remove();
  for (const [index, node] of next.entries()) {
    const old = from.childNodes[index];
    if (!old) from.append(node);
    else if (old instanceof Element && node instanceof Element && old.nodeName === node.nodeName) {
      for (const { name } of [...old.attributes]) if (!node.hasAttribute(name)) old.removeAttribute(name);
      for (const { name, value } of node.attributes) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
      morph(old, node);
    } else if (old instanceof Text && node instanceof Text) { if (old.data !== node.data) old.data = node.data; }
    else old.replaceWith(node);
  }
}

/** `css`: the plugin's styles. They reach this markup and nothing else. */
export function Markup({ html, css, parts = {} }: { html: string; css: string; parts?: Partial<Record<Part, ReactNode>> }) {
  const host = useRef<HTMLDivElement>(null);
  const root = () => host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
  useEffect(() => { const at = host.current!.ownerDocument; root().adoptedStyleSheets = [sheetsOf(at).base, cleanSheet(css, at)]; }, [css]);
  useEffect(() => {
    const next = document.createElement("template");
    next.innerHTML = cleanMarkup(html);
    openSlots(next.content);
    morph(root(), next.content);
  }, [html]);
  // The fence stands around the shadow tree: against `:host` rules inside it, one of ours could lose.
  return <div style={{ contain: "content" }}><div ref={host} data-plugin-markup="">
    {PARTS.map((part) => (parts[part] == null ? null : <span key={part} slot={slotOf(part)} style={{ display: "none" }}>{parts[part]}</span>))}
  </div></div>;
}
