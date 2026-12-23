/**
 * Writes shared/icons.json: the icons a plugin can use, as T3 Code draws them. Run after T3 Code took a new Lucide, or to add one:
 * put its name into the file with an empty text, then `node cli/icons.ts`.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Failed, ROOT } from "./run.ts";
import { checkoutOf, pinned } from "./upstream.ts";

export const ICONS_FILE = path.join(ROOT, "shared/icons.json");
/** The drawing alone, without the svg around it. */
export async function drawIcon(checkout: string, name: string): Promise<string> {
  const file = path.join(checkout, "apps/web/node_modules/lucide-react/dist/esm/icons", `${name}.js`);
  if (!fs.existsSync(file)) throw new Failed(`Lucide has no "${name}"`);
  const { __iconNode } = (await import(pathToFileURL(file).href)) as { __iconNode?: [string, Record<string, string>][] };
  // An older name leads to the new one.
  if (!__iconNode) return drawIcon(checkout, /from '\.\/([\w-]+)\.js'/.exec(fs.readFileSync(file, "utf8"))![1]!);
  return __iconNode.map(([tag, { key: _key, ...attributes }]) => `<${tag} ${Object.entries(attributes).map(([name, value]) => `${name}="${value}"`).join(" ")}/>`).join("");
}

if (import.meta.main) {
  const names = Object.keys(JSON.parse(fs.readFileSync(ICONS_FILE, "utf8")) as object).sort(), checkout = checkoutOf(pinned().commit);
  const drawn = await Promise.all(names.map(async (name) => [name, await drawIcon(checkout, name)] as const));
  fs.writeFileSync(ICONS_FILE, `${JSON.stringify(Object.fromEntries(drawn), null, 1)}\n`);
  console.log(`${names.length} icons`);
}
