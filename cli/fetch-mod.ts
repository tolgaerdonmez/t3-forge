/** A mod's files, from this project, a folder or a repository. Nothing of it runs here. */
import fs from "node:fs";
import path from "node:path";
import type { Home } from "../hub/home.ts";
import { isInnerPath, isModId } from "../shared/manifest.ts";
import { Failed, FETCH_MS, modsOf, ROOT, run } from "./run.ts";

export const USAGE = "install <name | ./folder | git address>. More: node cli/main.ts install --help";
export interface Found { readonly folder: string; readonly source: string; readonly isOurs?: boolean; readonly id: string; /** The branch or tag it was asked for. */ readonly ref?: string; readonly clear: () => void }
export async function fetchMod(given: string, inner: string | undefined, home: Home): Promise<Found> {
  // One of this project's own, by its name.
  if (isModId(given)) {
    const folder = path.join(ROOT, "mods", given);
    if (!fs.existsSync(folder)) throw new Failed(`This project has no mod "${given}"`, `It has ${modsOf(ROOT).map((one) => path.basename(one)).join(", ")}. A folder needs a slash: ./${given}`);
    return { folder, source: `this project, mods/${given}`, isOurs: true, id: given, clear: () => {} };
  }
  if (inner !== undefined && !isInnerPath(inner)) throw new Failed(`"${inner}" is no folder inside a repository`);
  if (fs.existsSync(given)) {
    const root = path.resolve(given), folder = inside(root, inner);
    return { folder, source: folder, id: path.basename(folder), clear: () => {} };
  }
  // The address a browser shows for a folder of a repository.
  const [, repository, treeRef, treeFolder] = /^(https:\/\/[^/]+\/[^#]+?)\/(?:-\/)?tree\/([^/#]+)\/([^#]+?)\/*$/.exec(given) ?? [], [plain, hash] = given.split("#") as [string, string?];
  const address = repository ?? plain, ref = treeRef ?? hash, sub = inner ?? treeFolder;
  if (!/^(https:\/\/|git@|ssh:\/\/)/.test(address) || ref?.startsWith("-") || (sub !== undefined && !isInnerPath(sub))) throw new Failed(`"${given}" is neither a mod of this project, nor a folder, nor a git address`, USAGE);
  fs.mkdirSync(home.incoming, { recursive: true, mode: 0o700 });
  // Its own for each: the timer may look for updates while an agent brings another mod.
  const clone = fs.mkdtempSync(path.join(home.incoming, ".fetched-")), clear = () => fs.rmSync(clone, { recursive: true, force: true });
  try {
    await run("git", ["-c", "http.lowSpeedLimit=1", "-c", "http.lowSpeedTime=15", "clone", "--quiet", "--depth", "1", ...(ref ? ["--branch", ref] : []), "--", address, clone], { env: { GIT_TERMINAL_PROMPT: "0" }, most: FETCH_MS })
      .catch((error: Error) => { throw new Failed(error.message, "Check the address, and that this computer may read it"); });
    const commit = (await run("git", ["-C", clone, "rev-parse", "HEAD"])).output.trim(), folder = inside(clone, sub);
    return { folder, source: `${address}#${commit}${sub ? `, ${sub}` : ""}`, id: path.basename(sub ?? address.replace(/\/+$/, ""), ".git"), ...(ref ? { ref } : {}), clear };
  } catch (error) { clear(); throw error; }
}

/** The mod's folder, or an answer with the ones that are there. */
function inside(root: string, inner: string | undefined): string {
  const folder = path.join(root, inner ?? "."), real = fs.existsSync(folder) ? fs.realpathSync(folder) : null, start = fs.realpathSync(root);
  // A link in the repository could lead to any folder of the user's.
  if (real !== null && real !== path.join(start, inner ?? ".")) throw new Failed(`${inner} leads somewhere else`);
  if (real !== null && fs.existsSync(path.join(real, "mod.json"))) return real;
  const others = modsOf(root).map((one) => path.relative(root, one).split(path.sep).join("/"));
  throw new Failed(`There is no mod.json in ${inner ?? "that folder"}`, others.length > 0 ? `Mods are in ${others.join(", ")}. Name one: --folder ${others[0]}` : "Ask whoever wrote it where the mod is");
}
