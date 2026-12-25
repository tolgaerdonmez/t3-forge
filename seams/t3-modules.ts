/**
 * T3 Code's modules under the names its own source uses. What the page loads at its start anyway is handed out as
 * it is, so it costs nothing. What mods use most is there, too. All others would tear the page into many more pieces
 * and make it open slower, so of those only what a mod asks for is added.
 */
import fs from "node:fs";
import path from "node:path";
import { around, fileOf } from "./vite.ts";

const IMPORT = /^(?:import|export)\s+(?!type\b)(?:([^;"']*?)\s*from\s*)?"([^"]+)"/gm, ONLY_TYPES = /^\{(\s*type\s+[^,}]+,?)*\s*\}$/;
/** What mods want from T3 Code's page that isn't in it by itself: modules it loads later or never, and functions to go around. */
export interface Extras { readonly modules: readonly string[]; readonly wraps: readonly string[] }
export const NOTHING: Extras = { modules: [], wraps: [] };
/** Folders of T3 Code's that every page has whole, and functions a mod can go around in every page: most mods need no build then. */
const USUAL = ["components/ui", "components/sidebar", "hooks", "state"], USUAL_WRAPS = ["~/components/chat/useComposerMenuItems#useComposerMenuItems"];
const PACKAGE = /^(@[\w.-]+\/)?[\w.-]+/, IS_TEST = /\.(?:test|spec|stories?)\.tsx?$/;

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

function usual(checkout: string): Extras {
  const src = path.join(checkout, "apps/web/src"),
    walk = (folder: string, inside = ""): string[] => {
      const dir = path.join(src, folder, inside);
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const file = inside === "" ? entry.name : `${inside}/${entry.name}`;
        return entry.isDirectory() ? walk(folder, file) : entry.isFile() ? [file] : [];
      });
    };
  const wraps = USUAL_WRAPS.filter((key) => canWrap(checkout, key));
  // Tests and stories are not modules a mod can use; a name such as toast.logic.ts is.
  const modules = USUAL.flatMap((folder) => walk(folder).filter((file) => /\.tsx?$/.test(file) && !/\.d\.ts$/.test(file) && !IS_TEST.test(file)).map((file) => `~/${folder}/${file.replace(/\.tsx?$/, "")}`));
  return { modules: [...new Set([...modules, ...wraps.map((key) => key.split("#")[0]!)])], wraps };
}
const canWrap = (checkout: string, key: string) => { const [from, name] = key.split("#") as [string, string], file = fileOf(checkout, from); return file !== undefined && around(fs.readFileSync(file, "utf8"), name, from, "") !== null; };

/** Of what mods ask for, what has to be put into the page besides, and what this T3 Code doesn't have. */
export function sortExtras(checkout: string, asked: Extras, start = atStart(checkout), known = usual(checkout)): { readonly extras: Extras; readonly gone: readonly string[] } {
  const packages = path.join(checkout, "apps/web/node_modules");
  const isThere = (from: string) => (from.startsWith("~/") ? fileOf(checkout, from) !== undefined : PACKAGE.test(from) && fs.existsSync(path.join(packages, PACKAGE.exec(from)![0])));
  const isWrappable = (key: string) => canWrap(checkout, key);
  const modules = [...new Set(asked.modules)].filter((from) => !start.includes(from) && !known.modules.includes(from)).sort(), wraps = [...new Set(asked.wraps)].filter((key) => !known.wraps.includes(key)).sort();
  return { extras: { modules: modules.filter(isThere), wraps: wraps.filter(isWrappable) }, gone: [...modules.filter((from) => !isThere(from)), ...wraps.filter((key) => !isWrappable(key))] };
}

/** All functions a mod can go around in the page with these. */
export const wrapsOf = (checkout: string, extras: Extras) => [...new Set([...usual(checkout).wraps, ...extras.wraps])];
/** The file host/t3-modules.ts of one page. */
export function t3Modules(checkout: string, asked: Extras): string {
  const start = atStart(checkout), always = usual(checkout), { extras, gone } = sortExtras(checkout, asked, start, always), known = (from: string, get: string) => `  ${JSON.stringify(from)}: () => ${get},`;
  return `// @ts-nocheck
${start.map((from, n) => `import * as m${n} from ${JSON.stringify(from)};`).join("\n")}
export const T3: Readonly<Record<string, () => Record<string, unknown> | Promise<Record<string, unknown>>>> = {
${[...start.map((from, n) => known(from, `m${n}`)), ...[...always.modules.filter((from) => !start.includes(from)), ...extras.modules].map((from) => known(from, `import(${JSON.stringify(from)})`))].join("\n")}
};
export const WRAPS = ${JSON.stringify([...new Set([...always.wraps, ...extras.wraps])])};
export const GONE = ${JSON.stringify(gone)};
`;
}
