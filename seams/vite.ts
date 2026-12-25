/** Wraps T3 Code's exports at the attach points while Vite reads them. Its files on disk never change. */
import fs from "node:fs";
import path from "node:path";
import { POINTS } from "./points.ts";

interface Context { error(message: string): never }

/** Some files name what they export in a list at their end. Gives the file with this one exported where it stands, or null. */
function exportedByList(code: string, name: string): string | null {
  const start = new RegExp(`^((async )?(function|const) ${name}\\b)`, "m"), list = /^export \{([^}]*)\};?$/m.exec(code), names = list?.[1]!.split(",").map((one) => one.trim()).filter(Boolean) ?? [];
  if (!list || !names.includes(name) || !start.test(code)) return null;
  return code.replace(list[0], `export { ${names.filter((one) => one !== name).join(", ")} };`).replace(start, "export $1");
}

const PLACES = [["~/", "apps/web/src/"]] as const;
const keyOfFile = (root: string, file: string) => `~/${path.relative(path.join(root, "apps/web/src"), file).replace(/\.tsx?$/, "").replace(/\/index$/, "")}`;
/** A module path of T3 Code's own: no `.` or `..` or empty piece, so never outside its sources. */
const isInner = (from: string) => /^[\w@][\w@./-]*$/.test(from) && !from.split("/").some((part) => part === "" || part === "." || part === "..");
/** The file behind a name like "~/hooks/useTheme", with or without its extension, or a folder's `/index`. */
export function fileOf(root: string, from: string): string | undefined {
  const [start, folder] = PLACES.find(([one]) => from.startsWith(one)) ?? [], inner = from.slice(start?.length ?? 0);
  if (start === undefined || !isInner(inner)) return undefined;
  return ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => path.join(root, folder!, inner + end)).find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
}
/** Puts a function of T3 Code's behind one that asks host/around.ts. Null where there is no such function. */
export function around(code: string, name: string, from: string, host: string): string | null {
  const start = new RegExp(`export (async )?(function|const) ${name}\\b`), text = exportedByList(code, name) ?? code, found = start.exec(text);
  if (!found) return null;
  const own = `${name}__own`, ask = /^use[A-Z]/.test(name) ? "useCalled" : "called", key = JSON.stringify(`${from}#${name}`);
  return `${text.replace(start, `${found[1] ?? ""}${found[2]} ${own}`)}\nimport { ${ask} as ${ask}__${name}, wrapped as wrapped__${name} } from ${JSON.stringify(path.join(host, "around.ts"))};\nexport function ${name}(...input) { return ${ask}__${name}(${key}, input); }\nwrapped__${name}(${key}, ${name}, ${own});\n`;
}

/** `t3`: T3 Code's root. `host`: where our host folder lies while building. */
export function seams(t3: string, host: string, wraps: readonly string[] = []) {
  // Vite names files by their real place, also when a folder above is a link.
  const byFile = new Map(POINTS.map((point) => [path.join(fs.realpathSync(t3), point.file), point]));
  const reached = new Set<string>(), asked = new Map<string, string[]>();
  for (const key of wraps) { const [from, name] = key.split("#") as [string, string], file = fileOf(fs.realpathSync(t3), from); if (file) asked.set(file, [...(asked.get(file) ?? []), name]); }
  return {
    name: "mod-seams",
    enforce: "pre" as const,
    // T3 Code's own files make their elements through ours, everything else through React's.
    resolveId(source: string, importer: string | undefined) {
      if (source !== "react/jsx-runtime" || !importer?.startsWith(path.join(fs.realpathSync(t3), "apps/web/src")) || importer.startsWith(fs.realpathSync(path.dirname(host)))) return null;
      return path.join(host, "jsx.ts");
    },
    transform(this: Context, given: string, id: string) {
      const point = byFile.get(id), names = asked.get(id) ?? [];
      const code = names.reduce((text, name) => around(text, name, keyOfFile(fs.realpathSync(t3), id), host) ?? text, given);
      if (!point) return names.length > 0 ? { code, map: null } : null;
      const start = new RegExp(`export (async )?(function|const) ${point.name}\\b`), named = exportedByList(code, point.name), text = named ?? code, found = start.exec(text);
      if (!found) return this.error(`Attach point "${point.key}": ${point.file} no longer exports ${point.name}`);
      reached.add(point.key);
      const own = `${point.name}__t3`;
      // A hook's wrapper keeps a hook's name, or the React Compiler would cache its result.
      const wrap = /^use[A-Z]/.test(point.name) ? "useSeam__" : "seam__";
      return {
        code: `${text.replace(start, `${found[1] ?? ""}${found[2]} ${own}`)}\nimport { ${point.wrapper} as ${wrap} } from ${JSON.stringify(path.join(host, point.from))};\nexport function ${point.name}(props) { return ${wrap}(${own}, props); }\n`,
        map: null,
      };
    },
    buildEnd(this: Context, error?: Error) {
      const missed = POINTS.filter((point) => !reached.has(point.key));
      if (!error && missed.length > 0) this.error(`Attach point ${missed.map((point) => `"${point.key}" (${point.file})`).join(", ")} was never reached: T3 Code moved or dropped the file`);
    },
  };
}
