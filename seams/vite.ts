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

/** `t3`: T3 Code's root. `host`: where our host folder lies while building. */
export function seams(t3: string, host: string) {
  // Vite names files by their real place, also when a folder above is a link.
  const byFile = new Map(POINTS.map((point) => [path.join(fs.realpathSync(t3), point.file), point]));
  const reached = new Set<string>();
  return {
    name: "plugin-seams",
    enforce: "pre" as const,
    transform(this: Context, code: string, id: string) {
      const point = byFile.get(id);
      if (!point) return null;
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
