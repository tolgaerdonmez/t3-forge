/** The icons of icons.json, for a plugin's page: <i class="icon-check"></i>. They take the color of the text and, in a button, the button's size. */
export const iconStyles = (icons: Readonly<Record<string, string>>): string => {
  const names = Object.keys(icons), address = (inner: string) => `url("data:image/svg+xml,${encodeURIComponent(svg(inner))}")`;
  return [
    `:root { --icon: 1rem; ${names.map((name) => `--icon-${name}: ${address(icons[name]!)};`).join(" ")} }`,
    `[class^="icon-"], [class*=" icon-"] { display: inline-block; flex: none; width: var(--icon); height: var(--icon); background: currentColor; mask: var(--drawing) center / contain no-repeat; pointer-events: none; }`,
    ...names.map((name) => `.icon-${name} { --drawing: var(--icon-${name}); }`),
  ].join("\n");
};
const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
