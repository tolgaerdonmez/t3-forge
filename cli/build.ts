/** Builds T3 Code's page with the host inside, and checks beforehand that both still fit. */
import fs from "node:fs";
import path from "node:path";
import { NAME } from "../shared/brand.ts";
import { POINTS } from "../seams/points.ts";
import { type Extras, NOTHING, t3Modules, wrapsOf } from "../seams/t3-modules.ts";
import { Failed, ROOT, run } from "./run.ts";

/** Our folder inside the checkout while something works on it. T3 Code's own files stay as they are. Each work has its own, so they can run side by side. */
async function withHost<T>(checkout: string, name: string, work: (host: string) => Promise<T>, extras?: Extras): Promise<T> {
  const folder = path.join(checkout, "apps/web/src", name);
  fs.rmSync(folder, { recursive: true, force: true });
  for (const part of ["host", "shared"]) fs.cpSync(path.join(ROOT, part), path.join(folder, part), { recursive: true });
  // Only a page needs T3 Code's modules. With all of them a type check takes many times as long.
  if (extras) fs.writeFileSync(path.join(folder, "host/t3-modules.ts"), t3Modules(checkout, extras));
  try { return await work(folder); } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

/** An attach point no longer fits. Says which, so an update can show what T3 Code changed there. */
export class Drift extends Failed {
  readonly points: readonly string[];
  constructor(message: string, points: readonly string[]) { super(message); this.points = points; }
}

const MISTAKE = "mistake-on-purpose";
/** T3 Code's own type check over our folder and what `add` puts beside it. Gives back every error in there, with the file as seen from our folder. */
export async function typeErrors(checkout: string, what: string, add: (folder: string) => void): Promise<string[]> {
  const name = `${NAME}-${what}`;
  return withHost(checkout, name, async (folder) => {
    add(folder);
    // A mistake on purpose. If nobody finds it, nobody looked.
    fs.writeFileSync(path.join(folder, `${MISTAKE}.ts`), "export const wrong: string = 1;\n");
    // A mod gets the types of what we hand it under this project's name.
    fs.writeFileSync(path.join(folder, "types.d.ts"), `declare module ${JSON.stringify(NAME)} { export * from "~/${name}/host/full.tsx"; }\n`);
    // Behind a link the compiler would name the files another way.
    const web = fs.realpathSync(path.join(checkout, "apps/web")), config = path.join(web, `.${name}.tsconfig.json`);
    fs.writeFileSync(config, JSON.stringify({ extends: "./tsconfig.json", include: ["src/vite-env.d.ts", `src/${name}/**/*`] }));
    try {
      const { output } = await run(path.join(checkout, "node_modules/.bin/effect-tsgo"), ["tsc", "-p", config, "--noEmit", "--pretty", "false"], { cwd: web, allowFail: true });
      const lines = output.split("\n"), ours = [] as string[];
      let inOurs = false;
      for (const line of lines) {
        // Lines that start with a space go on with the error above them.
        if (!line.startsWith(" ")) inOurs = line.startsWith(`src/${name}/`);
        if (inOurs) { if (line.startsWith(" ")) ours[ours.length - 1] += `\n${line}`; else ours.push(line.slice(`src/${name}/`.length)); }
      }
      const planted = ours.findIndex((error) => error.startsWith(`${MISTAKE}.ts(`));
      if (planted < 0) throw new Failed(`The type check itself failed, it didn't see a mistake made on purpose:\n${output.slice(-2000)}`);
      ours.splice(planted, 1);
      return ours.map((error) => error.replaceAll(`src/${name}/`, ""));
    } finally { fs.rmSync(config, { force: true }); }
  });
}
/** Types only, no build: does T3 Code still have everything the host uses, in the same shape? */
export async function checkContract(checkout: string): Promise<void> {
  const errors = await typeErrors(checkout, "types", (folder) => fs.copyFileSync(path.join(ROOT, "tests/contract.ts"), path.join(folder, "contract.ts")));
  if (errors.length > 0) throw new Drift(`${errors.length} places where T3 Code no longer fits:\n${errors.join("\n")}`, pointsIn(errors.join("\n")));
}
/** The sections of tests/contract.ts and the wrappers in host/seams.tsx carry the names of attach points. */
function pointsIn(errors: string): string[] {
  const found = new Set<string>();
  for (const [file, inner, name] of [["tests/contract.ts", "contract.ts", /^\/\/ @point (.+)/], ["host/seams.tsx", "host/seams.tsx", /^export const (\w+)/]] as const) {
    const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split("\n");
    for (const [, line] of errors.matchAll(new RegExp(`^(?:.*/)?${inner}\\((\\d+),`, "gm"))) {
      const names = lines.slice(0, Number(line)).findLast((text) => name.test(text));
      for (const one of name.exec(names ?? "")?.[1]?.trim().split(" ") ?? []) found.add(one);
    }
  }
  return POINTS.filter((point) => found.has(point.key) || new RegExp(`\\b${point.name}\\b`).test(errors)).map((point) => point.key);
}

/** `plain`: T3 Code's page without the host, to compare with. */
export async function build(given: string, out: string, { plain = false, extras = NOTHING }: { plain?: boolean; extras?: Extras } = {}): Promise<void> {
  // By two ways to the same file the page would hold it twice, and what a mod says to one the other never hears.
  const checkout = fs.realpathSync(given), web = path.join(checkout, "apps/web"), target = path.resolve(out), fresh = `${target}.building`;
  fs.rmSync(fresh, { recursive: true, force: true });
  const vite = (...args: string[]) => run(path.join(web, "node_modules/.bin/vp"), ["build", "--outDir", fresh, "--emptyOutDir", ...args], { cwd: web, allowFail: true, env: { T3CODE_WEB_SOURCEMAP: "0" } });
  const work = async (folder?: string) => {
    if (!folder) return vite();
    const config = path.join(web, `.${NAME}.config.ts`);
    fs.writeFileSync(config, `import upstream from "./vite.config.ts";
import { seams } from ${JSON.stringify(path.join(ROOT, "seams/vite.ts"))};
export default async (env) => { const base = await upstream(env); return { ...base, plugins: [seams(${JSON.stringify(checkout)}, ${JSON.stringify(path.join(folder, "host"))}, ${JSON.stringify(wrapsOf(checkout, extras))}), ...base.plugins] }; };
`);
    try { return await vite("--config", path.basename(config)); } finally { fs.rmSync(config, { force: true }); }
  };
  const { code, output } = await (plain ? work() : withPatches(checkout, () => withHost(checkout, NAME, work, extras)));
  if (code !== 0) {
    fs.rmSync(fresh, { recursive: true, force: true });
    const drift = output.split("\n").find((line) => line.includes("Attach point"));
    if (drift) throw new Drift(drift.replace(/^.*?(Attach point)/, "$1").trim(), POINTS.filter((point) => drift.includes(`"${point.key}"`)).map((point) => point.key));
    // As good as a point that is gone: the next hour's try would end the same way.
    throw new Drift(`The build failed:\n${output.slice(-3000)}`, []);
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(fresh, target);
}

const PATCHES = path.join(ROOT, "patches");
const patchFiles = () => fs.readdirSync(PATCHES).filter((file) => file.endsWith(".patch")).sort().map((file) => path.join(PATCHES, file));
async function withPatches<T>(checkout: string, work: () => Promise<T>): Promise<T> {
  const done: string[] = [];
  try {
    for (const file of patchFiles()) {
      const { code, output } = await run("git", ["-C", checkout, "apply", file], { allowFail: true });
      if (code !== 0) throw new Drift(`Patch ${path.basename(file)} no longer applies:\n${output}`, []);
      done.push(file);
    }
    return await work();
  } finally { for (const file of done.reverse()) await run("git", ["-C", checkout, "apply", "--reverse", file]); }
}
