/** Mods that run in T3 Code's own page: one script each, made with the tool that T3 Code builds its page with. */
import { createHmac } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stripVTControlCharacters } from "node:util";
import type { FullScript } from "../shared/protocol.ts";

interface Import { readonly type: string; readonly source: { readonly value: string }; readonly specifiers: readonly { readonly type: string; readonly imported?: { readonly name?: string; readonly value?: string } }[] }
interface Rolldown { rolldown(options: object): Promise<{ generate(options: object): Promise<{ output: readonly { code: string }[] }>; close(): Promise<void> }> }

const ENDS = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.js"];
/** A file of the mod's own. What lies outside its folder is in nobody's checksum. */
function ownFile(root: string, from: string, source: string): string {
  for (const end of ENDS) {
    const file = path.resolve(path.dirname(from), source + end);
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    if (!fs.realpathSync(file).startsWith(root + path.sep)) throw new Error(`${path.relative(root, from)} imports ${source}, which lies outside the mod's folder`);
    return file;
  }
  throw new Error(`${path.relative(root, from)} imports ${source}, which isn't there`);
}

/** `web`: apps/web of T3 Code's sources, for its tool. */
export async function compile(folder: string, main: string, web: string): Promise<FullScript> {
  const from = createRequire(path.join(web, "package.json")), load = async (name: string) => (await import(pathToFileURL(from.resolve(name)).href)) as unknown;
  const { rolldown } = (await load("vite/rolldown")) as Rolldown, { parseAst } = (await load("vite/rolldown/parseAst")) as { parseAst(code: string): { body: readonly Import[] } };
  const root = fs.realpathSync(folder);
  const bundle = await rolldown({
    input: path.join(root, main), logLevel: "silent", transform: { jsx: "react-jsx" }, moduleTypes: { ".css": "text", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".webp": "dataurl", ".gif": "dataurl", ".woff2": "dataurl" },
    plugins: [{ name: "mod", resolveId: (source: string, importer: string | undefined) => (importer === undefined ? null : /^\.{0,2}\//.test(source) ? ownFile(root, importer, source) : source.startsWith("\0") ? null : { id: source, external: true }) }],
  });
  try {
    const options = { exports: "named", codeSplitting: false }, module = (await bundle.generate({ ...options, format: "es" })).output[0]!.code;
    const needs: Record<string, string[]> = {};
    for (const node of parseAst(module).body) {
      if (node.type !== "ImportDeclaration") continue;
      const names = (needs[node.source.value] ??= []);
      for (const one of node.specifiers) { const name = one.type === "ImportSpecifier" ? (one.imported?.name ?? one.imported?.value) : undefined; if (name && !names.includes(name)) names.push(name); }
    }
    const later = new Set<string>(), given = (await bundle.generate({ ...options, format: "iife", name: "mod", globals: (id: string) => `T3[${JSON.stringify(id)}]` })).output[0]!.code;
    const code = given.replace(/\bimport\(\s*(["'`])([^"'`]+)\1\s*\)/g, (_, _quote, from: string) => { later.add(from); return `T3.later(${JSON.stringify(from)})`; });
    return { needs, later: [...later], calls: [...new Set([...module.matchAll(/\.call\(\s*"([\w.-]+)"/g)].map(([, name]) => name!))], code };
  } catch (error) { throw new Error(plain(error)); }
  finally { await bundle.close(); }
}
/** The tool tells its mistakes with its own steps. The author needs the first sentence, and the place in the file. */
function plain(error: unknown): string {
  const [first] = (error as { errors?: readonly { message?: string }[] }).errors ?? [], text = first?.message ?? (error instanceof Error ? error.message : String(error));
  return stripVTControlCharacters(text).split("\n").filter((line) => !/^\s+at |^\s*$/.test(line)).slice(0, 12).join("\n").replace(/^(\[[^\]]*mod\]\s*)?(Error: )?/, "");
}
/** Shows that a script comes from this hub: another program could answer at its address while it is off. */
export const signature = (proof: string, id: string, code: string) => createHmac("sha256", proof).update(`${id}\0${code}`).digest("base64url");
