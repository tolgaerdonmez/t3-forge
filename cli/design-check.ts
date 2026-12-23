/** Where a plugin leaves T3 Code's look: docs/design.md in code. It warns, it doesn't refuse. */

/** Runs in the plugin's page, so it stands alone. Every mistake once, with one example. */
export async function lookAt(): Promise<string[]> {
  const found = new Map<string, string>(), warn = (what: string, where: string) => { if (!found.has(what)) found.set(what, where); };
  const nameOf = (element: Element) => { const text = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24); return `<${element.tagName.toLowerCase()}${element.classList.length > 0 ? ` class="${element.classList}"` : ""}>${text ? ` “${text}”` : ""}`; };
  const isSeen = (element: Element) => { const box = element.getBoundingClientRect(), own = getComputedStyle(element); return box.width > 1 && box.height > 1 && own.visibility !== "hidden" && own.opacity !== "0"; };

  // What the plugin wrote itself, not what @base.css says.
  const rules = (list: CSSRuleList): CSSStyleRule[] => [...list].flatMap((rule) => (rule instanceof CSSStyleRule ? [rule, ...rules(rule.cssRules)] : "cssRules" in rule ? rules((rule as CSSGroupingRule).cssRules) : []));
  const own = [...document.styleSheets].flatMap((sheet) => { if (/@(base|icons)\.css$/.test(sheet.href ?? "")) return []; try { return rules(sheet.cssRules).map((rule) => [rule.style, rule.selectorText] as const); } catch { return []; } });
  const written = [...own, ...[...document.querySelectorAll<HTMLElement>("[style]")].map((element) => [element.style, nameOf(element)] as const)];
  for (const [style, where] of written) for (const name of style) {
    // A color with a name of its own is meant: a face, a drawing.
    if (name.startsWith("--")) continue;
    const value = style.getPropertyValue(name);
    if (name === "font-family" && !/var\(|^inherit$/.test(value)) warn(`a font of its own: ${value}. T3 Code's are var(--font-sans) and var(--font-mono)`, where);
    if (/color|background|shadow|fill|stroke|border|outline/.test(name) && !/var\(/.test(value.replace(/rgba?\(0,? 0,? 0[^)]*\)/g, "")) && /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i.test(value.replace(/rgba?\(0,? 0,? 0[^)]*\)|url\([^)]*\)/g, ""))) warn(`a fixed color, ${name}: ${value}. It stays the same in every theme`, where);
  }

  const SIZES = [10, 11, 12, 14, 16, 18, 20, 24], unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode.textContent?.trim() ?? "", element = texts.currentNode.parentElement;
    if (text === "" || !element || element.closest("script, style, svg, option") || !isSeen(element)) continue;
    const size = Math.round((parseFloat(getComputedStyle(element).fontSize) / unit) * 100) / 100;
    if (!SIZES.includes(size)) warn(`text of ${size}px. T3 Code has ${SIZES.join(", ")}`, nameOf(element));
    // Keys and numbers are no icons.
    if (!element.closest("kbd, code, pre") && /^[\p{So}\p{Sm}\p{Extended_Pictographic}←-⇿✀-➿‹›«»×•…\ufe0f]+$/u.test(text) && !/^[\d…•]+$/.test(text)) warn(`the character ${text} as an icon. Take one like <i class="icon-check">`, nameOf(element));
  }

  const targets = [...document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [role=button], [tabindex='0']")].filter((element) => isSeen(element) && !(element as HTMLButtonElement).disabled);
  for (const target of targets) {
    const { width, height } = target.getBoundingClientRect(), least = target.matches("input[type=checkbox], input[type=radio]") ? 16 : 20;
    if (getComputedStyle(target).display !== "inline" && Math.min(width, height) < (least - 0.5) * unit) warn(`a target of ${Math.round(width)}×${Math.round(height)}px. T3 Code's smallest has ${least}`, nameOf(target));
  }
  // One of each kind is enough.
  const kinds = new Map(targets.map((target) => [`${target.tagName}.${target.className}`, target] as const)), before = document.activeElement as HTMLElement | null;
  for (const target of [...kinds.values()].slice(0, 40)) {
    const look = () => [target, target.parentElement!, target.parentElement?.parentElement ?? target].map((element) => { const own = getComputedStyle(element); return [own.outlineStyle === "none" ? "" : own.outline, own.boxShadow === "none" ? "" : own.boxShadow, own.borderColor, own.backgroundColor, own.textDecorationLine]; });
    // A shadow or line that only goes away shows nothing.
    const shows = (plain: string[][]) => look().some((parts, element) => parts.some((part, at) => part !== "" && part !== plain[element]![at]));
    before?.blur();
    const plain = look();
    target.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    // Colors that change slowly count when they have arrived.
    if (!shows(plain)) await new Promise((resolve) => setTimeout(resolve, 220));
    if (document.activeElement === target && !shows(plain)) warn("nobody sees the focus", nameOf(target));
    target.blur();
  }
  before?.focus?.();
  return [...found].map(([what, where]) => `${what} (${where})`);
}

/** A list file's styles never reach a page of their own. */
export function lookAtStyles(css: string): string[] {
  const found = new Map<string, string>();
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const [, name, value] of body!.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
    const where = selector!.trim(), warn = (what: string) => { if (!found.has(what)) found.set(what, where); };
    if (name!.startsWith("--")) continue;
    if (/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\((?!0 0 0)/i.test(value!)) warn(`a fixed color, ${name}: ${value!.trim()}`);
    if (name === "font-family") warn(`a font of its own: ${value}`);
    const size = name === "font-size" ? /^([\d.]+)(px|rem)$/.exec(value!.trim()) : null, px = size && Number(size[1]) * (size[2] === "rem" ? 16 : 1);
    if (px && ![10, 11, 12, 14, 16, 18, 20, 24].includes(px)) warn(`text of ${px}px. T3 Code has 12 and 14 in its list`);
  }
  return [...found].map(([what, where]) => `${what} (${where})`);
}
