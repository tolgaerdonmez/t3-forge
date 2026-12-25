/** Mods that run in T3 Code's own page: one script each, made with the tool that T3 Code builds its page with. */
import { createHmac } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stripVTControlCharacters } from "node:util";
import type { FullScript } from "../shared/protocol.ts";

interface Ast { readonly type: string; readonly [key: string]: unknown }
const isAst = (value: unknown): value is Ast => typeof value === "object" && value !== null && typeof (value as { type?: unknown }).type === "string";
const astNodes = (value: unknown): Ast[] => (Array.isArray(value) ? value : []).filter(isAst);
const childAsts = (node: Ast): Ast[] => Object.entries(node).flatMap(([key, value]) => (key === "type" ? [] : Array.isArray(value) ? value.filter(isAst) : isAst(value) ? [value] : []));
const isFunction = (node: unknown): node is Ast => isAst(node) && (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression");
interface Rolldown { rolldown(options: object): Promise<{ generate(options: object): Promise<{ output: readonly { code: string }[] }>; close(): Promise<void> }> }

/** The name of a module specifier, an imported or exported name. */
const nameOf = (node: unknown): string | undefined => {
  if (!isAst(node)) return undefined;
  if (typeof node.name === "string") return node.name;
  return typeof node.value === "string" ? node.value : undefined;
};
/** The function the mod's default export is, however the bundler wrote it. */
function defaultFunction(program: Ast): Ast | undefined {
  const body = astNodes(program.body), named = new Map<string, Ast>();
  for (const statement of body) {
    if (statement.type === "FunctionDeclaration" && isAst(statement.id) && typeof statement.id.name === "string") named.set(statement.id.name, statement);
    if (statement.type === "VariableDeclaration") for (const declaration of astNodes(statement.declarations)) {
      const name = nameOf(declaration.id), init = declaration.init;
      if (name !== undefined && isFunction(init)) named.set(name, init);
    }
  }
  for (const statement of body) {
    if (statement.type === "ExportDefaultDeclaration") {
      if (isFunction(statement.declaration)) return statement.declaration;
      const name = nameOf(statement.declaration);
      if (name !== undefined) return named.get(name);
    }
    if (statement.type === "ExportNamedDeclaration" && (statement.declaration === null || statement.declaration === undefined))
      for (const specifier of astNodes(statement.specifiers)) {
        if (specifier.type !== "ExportSpecifier" || nameOf(specifier.exported) !== "default") continue;
        const name = nameOf(specifier.local);
        if (name !== undefined) return named.get(name);
      }
  }
  return undefined;
}
/** The first parameter's name, when it is a plain one. */
function firstParameter(fn: Ast): string | undefined {
  let [first] = astNodes(fn.params);
  if (first?.type === "AssignmentPattern") first = isAst(first.left) ? first.left : undefined;
  return first?.type === "Identifier" ? nameOf(first) : undefined;
}
/** The text of a string literal or a template without parts. */
function textOf(node: Ast | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type !== "TemplateLiteral" || astNodes(node.expressions).length > 0) return undefined;
  const [quasi] = astNodes(node.quasis), value = quasi && isAst(quasi) && typeof quasi.value === "object" && quasi.value !== null ? (quasi.value as { readonly cooked?: unknown; readonly raw?: unknown }) : undefined;
  if (value === undefined) return undefined;
  return typeof value.cooked === "string" ? value.cooked : typeof value.raw === "string" ? value.raw : undefined;
}
/** Every name a binding pattern binds. */
const namesIn = (pattern: unknown): string[] => {
  if (!isAst(pattern)) return [];
  if (pattern.type === "Identifier") return typeof pattern.name === "string" ? [pattern.name] : [];
  if (pattern.type === "AssignmentPattern") return namesIn(pattern.left);
  if (pattern.type === "RestElement") return namesIn(pattern.argument);
  if (pattern.type === "ArrayPattern") return astNodes(pattern.elements).flatMap(namesIn);
  if (pattern.type === "ObjectPattern") return astNodes(pattern.properties).flatMap((one) => namesIn(one.type === "Property" ? one.value : one));
  return [];
};
const declares = (statement: Ast, name: string): boolean =>
  (statement.type === "VariableDeclaration" && astNodes(statement.declarations).some((one) => namesIn(one.id).includes(name))) ||
  ((statement.type === "FunctionDeclaration" || statement.type === "ClassDeclaration") && nameOf(statement.id) === name);
/** A `var` or function anywhere in this function's own scope, not inside one of its functions. */
const hoists = (node: unknown, name: string): boolean => {
  if (!isAst(node)) return false;
  if (isFunction(node) || node.type === "ClassDeclaration" || node.type === "ClassExpression") return node.type === "FunctionDeclaration" && nameOf(node.id) === name;
  if (node.type === "VariableDeclaration" && node.kind === "var" && astNodes(node.declarations).some((one) => namesIn(one.id).includes(name))) return true;
  return childAsts(node).some((child) => hoists(child, name));
};
/** The server calls the mod's script makes on the object it is given, by name. Nothing else that says `.call`. */
function callsOf(program: Ast): string[] {
  const fn = defaultFunction(program), parameter = fn && firstParameter(fn);
  if (!fn || parameter === undefined || !isAst(fn.body) || hoists(fn.body, parameter)) return [];
  const found = new Set<string>();
  const walk = (node: Ast): void => {
    if (isFunction(node)) {
      if (node !== fn && (astNodes(node.params).some((param) => namesIn(param).includes(parameter)) || hoists(node.body, parameter))) return;
    } else if (node.type === "BlockStatement") {
      if (astNodes(node.body).some((statement) => declares(statement, parameter))) return;
    } else if (node.type === "CatchClause") {
      if (namesIn(node.param).includes(parameter)) return;
      if (isAst(node.body)) walk(node.body);
      return;
    } else if (node.type === "VariableDeclaration" && declares(node, parameter)) return;
    else if (node.type === "ForStatement" || node.type === "ForInStatement" || node.type === "ForOfStatement") {
      const init = node.type === "ForStatement" ? node.init : node.left;
      if (isAst(init) && init.type === "VariableDeclaration" && declares(init, parameter)) return;
    }
    if (node.type === "CallExpression") {
      const callee = node.callee, [first] = astNodes(node.arguments);
      if (isAst(callee) && callee.type === "MemberExpression" && callee.computed === false && isAst(callee.object) && callee.object.type === "Identifier" && callee.object.name === parameter && isAst(callee.property) && callee.property.type === "Identifier" && callee.property.name === "call") {
        const name = textOf(first);
        if (name !== undefined) found.add(name);
      }
    }
    for (const child of childAsts(node)) walk(child);
  };
  walk(fn.body);
  return [...found];
}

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
  const { rolldown } = (await load("vite/rolldown")) as Rolldown, { parseAst } = (await load("vite/rolldown/parseAst")) as { parseAst(code: string): Ast };
  const root = fs.realpathSync(folder);
  const bundle = await rolldown({
    input: path.join(root, main), logLevel: "silent", transform: { jsx: "react-jsx" }, moduleTypes: { ".css": "text", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".webp": "dataurl", ".gif": "dataurl", ".woff2": "dataurl" },
    plugins: [{ name: "mod", resolveId: (source: string, importer: string | undefined) => (importer === undefined ? null : /^\.{0,2}\//.test(source) ? ownFile(root, importer, source) : source.startsWith("\0") ? null : { id: source, external: true }) }],
  });
  try {
    const options = { exports: "named", codeSplitting: false }, module = (await bundle.generate({ ...options, format: "es" })).output[0]!.code, program = parseAst(module);
    const needs: Record<string, string[]> = {}, need = (from: string, name?: string) => { const names = (needs[from] ??= []); if (name !== undefined && !names.includes(name)) names.push(name); };
    for (const node of astNodes(program.body)) {
      const source = isAst(node.source) && typeof node.source.value === "string" ? node.source.value : undefined;
      if (source === undefined) continue;
      if (node.type === "ImportDeclaration") {
        need(source);
        for (const one of astNodes(node.specifiers)) {
          // A namespace import needs the module to be there, no single name in it.
          if (one.type === "ImportDefaultSpecifier") need(source, "default");
          else if (one.type === "ImportSpecifier") { const name = nameOf(one.imported); if (name !== undefined) need(source, name); }
        }
      } else if (node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") {
        // Handing on another module's export needs that module as much as importing it.
        need(source);
        for (const one of astNodes(node.specifiers)) if (one.type === "ExportSpecifier") { const name = nameOf(one.local); if (name !== undefined) need(source, name); }
      }
    }
    const later = new Set<string>(), given = (await bundle.generate({ ...options, format: "iife", name: "mod", globals: (id: string) => `T3[${JSON.stringify(id)}]` })).output[0]!.code;
    const code = given.replace(/\bimport\(\s*(["'`])([^"'`]+)\1\s*\)/g, (_, _quote, from: string) => { later.add(from); return `T3.later(${JSON.stringify(from)})`; });
    return { needs, later: [...later], calls: callsOf(program), code };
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
