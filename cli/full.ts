/** Mods with full access, seen from T3 Code's sources: what they want in its page, and what of it this version doesn't have. Nothing of a mod runs here. */
import fs from "node:fs";
import path from "node:path";
import { compile } from "../hub/full.ts";
import type { Home } from "../hub/home.ts";
import { type Extras, NOTHING, sortExtras } from "../seams/t3-modules.ts";
import { NAME } from "../shared/brand.ts";
import { type Manifest, parseManifest } from "../shared/manifest.ts";
import { Drift, typeErrors } from "./build.ts";
import { modsOf, tell } from "./run.ts";
import { checkoutOf, fetchUpstream, type Upstream } from "./upstream.ts";

type Full = Manifest & { readonly main: string };
export function fullManifest(folder: string): Full | null {
  try { const parsed = parseManifest(JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8"))); return "manifest" in parsed && parsed.manifest.access ? (parsed.manifest as Full) : null; } catch { return null; }
}
const compiled = (folder: string, { main }: Full, commit: string) => compile(folder, main, path.join(checkoutOf(commit), "apps/web"));

/** What the user's mods want in the page beyond what it holds by itself. Also those that are off, so switching one on needs no build. */
export async function extrasOf(home: Home, upstream: Upstream): Promise<Extras> {
  const all = [home.own, ...home.config().folders, home.installed].flatMap(modsOf).flatMap((folder) => { const manifest = fullManifest(folder); return manifest ? [{ folder, manifest }] : []; });
  if (all.length === 0) return NOTHING;
  await fetchUpstream(upstream);
  const modules: string[] = [], wraps: string[] = [];
  for (const { folder, manifest } of all) {
    wraps.push(...(manifest.wraps ?? []));
    // One that is broken says so itself, in T3 Code. It must not hold up the page of the others.
    try { const { needs, later } = await compiled(folder, manifest, upstream.commit); modules.push(...Object.keys(needs), ...later); } catch (error) { tell(`note  ${path.basename(folder)} was left out: ${error instanceof Error ? error.message : String(error)}`); }
  }
  return sortExtras(fs.realpathSync(checkoutOf(upstream.commit)), { modules, wraps }).extras;
}

export const isSame = (one: Extras, other: Extras | undefined) => other !== undefined && JSON.stringify([one.modules, one.wraps]) === JSON.stringify([other.modules, other.wraps]);
/** T3 Code's page and everybody else's mods don't wait for what one mod asks for: where no page can be built with it, it is built with `fallback`, and `refused` says what stayed out. */
export async function pageWith(extras: Extras, build: (extras: Extras) => Promise<string>, fallback: Extras = NOTHING): Promise<{ readonly folder: string; readonly extras: Extras; readonly refused?: Extras }> {
  try { return { folder: await build(extras), extras }; }
  catch (error) {
    if (isSame(extras, fallback) || !(error instanceof Drift)) throw error;
    tell(`note  no page can be built with what mods want from T3 Code: ${[...extras.modules, ...extras.wraps].join(", ")}\n${error.message.slice(0, 600)}`);
    return { folder: await build(fallback), extras: fallback, refused: extras };
  }
}

export interface Fit { /** Names this T3 Code doesn't have. The mod can't run. */ readonly gone: readonly string[]; /** What else its type check says. */ readonly wrong: readonly string[] }
const WORD = /^[A-Za-z_$][\w$]*$/;
/** Asks T3 Code's own type check. The names it takes stand in a file of ours, so a mod in plain JavaScript is looked at, too. */
export async function fitOf(folder: string, manifest: Full, upstream: Upstream): Promise<Fit> {
  const { needs, later, calls } = await compiled(folder, manifest, upstream.commit), asked: string[] = [], lines: string[] = [];
  const add = (what: string, line: string) => { asked.push(what); lines.push(line); };
  for (const [from, names] of Object.entries(needs)) {
    if (names.length === 0) add(from, `import ${JSON.stringify(from)};`);
    for (const name of names) add(`${name} from ${from}`, name === "default" ? `import _${lines.length} from ${JSON.stringify(from)};` : `import { ${WORD.test(name) ? name : JSON.stringify(name)} as _${lines.length} } from ${JSON.stringify(from)};`);
  }
  for (const from of later) add(from, `import ${JSON.stringify(from)};`);
  for (const key of manifest.wraps ?? []) { const [from, name] = key.split("#"); add(`${name} from ${from}`, `import { ${name} as _${lines.length} } from ${JSON.stringify(from)};`); }
  const calling = calls.map((name) => [name, `const _: CallName = ${JSON.stringify(name)};`] as const);
  for (const [name, line] of calling) add(`the call "${name}"`, `{ ${line} }`);
  const ASKS = "asks.ts", first = `import type { CallName } from ${JSON.stringify(NAME)};`;
  const errors = await typeErrors(checkoutOf(upstream.commit), "mod", (into) => {
    fs.cpSync(folder, path.join(into, "mod"), { recursive: true, filter: (file) => !/(^|\/)(node_modules|\.git|sample)$/.test(path.relative(folder, file)) });
    fs.writeFileSync(path.join(into, ASKS), [first, ...lines, "export {};"].join("\n"));
  });
  const gone = new Set<string>(), wrong: string[] = [];
  for (const error of errors) {
    const line = new RegExp(`^${ASKS.replace(".", "\\.")}\\((\\d+),`).exec(error)?.[1];
    if (line !== undefined) { const what = asked[Number(line) - 2]; if (what) gone.add(what); }
    // The same said again, in the mod's own file.
    else if (error.startsWith("mod/") && !/error TS(2305|2307|2614|2724):/.test(error)) wrong.push(error.slice(4));
  }
  return { gone: [...gone], wrong };
}
