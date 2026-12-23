/**
 * T3 Code's modules under the names its own source uses. What the page loads at its start anyway is handed out as
 * it is, so it costs nothing. The others would tear the page into other pieces, so only what a mod asks for is added.
 */
import fs from "node:fs";
import path from "node:path";
import { around, fileOf } from "./vite.ts";

const IMPORT = /^(?:import|export)\s+(?!type\b)(?:([^;"']*?)\s*from\s*)?"([^"]+)"/gm, ONLY_TYPES = /^\{(\s*type\s+[^,}]+,?)*\s*\}$/;
/** What mods want from T3 Code's page that isn't in it by itself: modules it loads later or never, and functions to go around. */
export interface Extras { readonly modules: readonly string[]; readonly wraps: readonly string[] }
export const NOTHING: Extras = { modules: [], wraps: [] };
const PACKAGE = /^(@[\w.-]+\/)?[\w.-]+/;

function atStart(checkout: string): string[] {
  const src = path.join(checkout, "apps/web/src"), seen = new Set<string>(), bare = new Set<string>(["react", "react/jsx-runtime", "react-dom"]);
  const find = (base: string) => ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => base + end).find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
  const walk = (file: string) => {
    if (seen.has(file) || !/\.tsx?$/.test(file)) return;
    seen.add(file);
    for (const [, names, from] of fs.readFileSync(file, "utf8").matchAll(IMPORT)) {
      if (names !== undefined && ONLY_TYPES.test(names)) continue;
      if (from!.startsWith("~/")) { const found = find(path.join(src, from!.slice(2))); if (found) walk(found); }
      else if (from!.startsWith(".")) { const found = find(path.resolve(path.dirname(file), from!.replace(/\.(js|tsx?)$/, ""))); if (found) walk(found); }
      else if (!/^(node:|virtual:|\/)|\?|\.css$/.test(from!)) bare.add(from!);
    }
  };
  for (const start of ["main.tsx", "bootstrap.tsx", "bootstrap.ts", "AppRoot.tsx"]) { const file = path.join(src, start); if (fs.existsSync(file)) walk(file); }
  const name = (file: string) => `~/${path.relative(src, file).replace(/\.tsx?$/, "").replace(/\/index$/, "")}`;
  return [...[...seen].filter((file) => !/\/(main|bootstrap)\.|routeTree|\/routes\//.test(file)).map(name), ...bare];
}

/** Of what mods ask for, what has to be put into the page, and what this T3 Code doesn't have. */
export function sortExtras(checkout: string, asked: Extras, start = atStart(checkout)): { readonly extras: Extras; readonly gone: readonly string[] } {
  const packages = path.join(checkout, "apps/web/node_modules");
  const isThere = (from: string) => (from.startsWith("~/") ? fileOf(checkout, from) !== undefined : PACKAGE.test(from) && fs.existsSync(path.join(packages, PACKAGE.exec(from)![0])));
  const canWrap = (key: string) => { const [from, name] = key.split("#") as [string, string], file = fileOf(checkout, from); return file !== undefined && around(fs.readFileSync(file, "utf8"), name, from, "") !== null; };
  const modules = [...new Set(asked.modules)].filter((from) => !start.includes(from)).sort(), wraps = [...new Set(asked.wraps)].sort();
  return { extras: { modules: modules.filter(isThere), wraps: wraps.filter(canWrap) }, gone: [...modules.filter((from) => !isThere(from)), ...wraps.filter((key) => !canWrap(key))] };
}

/** The file host/t3-modules.ts of one page. */
export function t3Modules(checkout: string, asked: Extras): string {
  const start = atStart(checkout), { extras, gone } = sortExtras(checkout, asked, start), known = (from: string, get: string) => `  ${JSON.stringify(from)}: () => ${get},`;
  return `// @ts-nocheck
${start.map((from, n) => `import * as m${n} from ${JSON.stringify(from)};`).join("\n")}
export const T3: Readonly<Record<string, () => Record<string, unknown> | Promise<Record<string, unknown>>>> = {
${[...start.map((from, n) => known(from, `m${n}`)), ...extras.modules.map((from) => known(from, `import(${JSON.stringify(from)})`))].join("\n")}
};
export const WRAPS = ${JSON.stringify(extras.wraps)};
export const GONE = ${JSON.stringify(gone)};
`;
}
