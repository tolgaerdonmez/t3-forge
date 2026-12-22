/** Somebody else's plugin. Nothing runs before the user agreed to exactly these files. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { checksum, readLock, writeLock } from "../../hub/lock.ts";
import { describeRights, isPluginId, type Manifest, parseManifest } from "../../shared/manifest.ts";
import { Failed, run, say } from "../run.ts";

export default async function install(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { agree: { type: "string" }, as: { type: "string" } } }), [source] = positionals;
  if (source === undefined) throw new Failed("install <folder or git address> [--as <name>] [--agree <checksum>]");
  const home = new Home(), id = values.as ?? path.basename(source.replace(/[#/]+$/, "").replace(/#.*$/, ""), ".git").toLowerCase();
  if (!isPluginId(id)) throw new Failed(`"${id}" can't be a plugin's name. Give it one: --as <name>`);
  const { folder, from } = await fetchPlugin(source, path.join(home.incoming, id)), manifest = read(folder), rights = describeRights(manifest);
  let code: string;
  try { code = checksum(folder); } catch (error) { throw new Failed(error instanceof Error ? error.message : String(error)); }
  const lock = readLock(home.lockFile), before = lock[id], target = path.join(home.installed, id);

  if (values.agree !== code) {
    // Apart, so a version can't pass for the origin.
    say(`${manifest.title}, version ${manifest.version}\nfrom ${from}\n${rights.map((right) => `  ${before && !before.rights.includes(right) ? "NEW: " : ""}${right}`).join("\n") || "  asks for nothing"}`);
    if (manifest.server) say(`\nIts program starts with ${manifest.server} and can do everything you can. Read all of it first, also before "check", which starts it.`);
    else if (manifest.uses.includes("threads") || manifest.places.list) say("\nIt sees your threads' names. A page can get such things out to others, by WebRTC for one, whatever it asks for here. Read its files first.");
    else say("\nIt sees which thread is open, what an agent hands a card, and what you type into it. A page can get that out to others, by WebRTC for one.");
    if (before && fs.existsSync(target)) say(`\n${(await run("git", ["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--", target, folder], { allowFail: true })).output.trim() || "No file differs from the installed one."}`);
    say(`\nThe files: ${folder}\nNothing is installed yet. After reading them:\n  install ${source} ${values.as ? `--as ${id} ` : ""}--agree ${code}`);
    if (values.agree !== undefined) throw new Failed("\nThe files are other ones than those you agreed to.");
    return;
  }
  if (fs.existsSync(path.join(home.own, id))) say(`note  your own plugin "${id}" hides this one`);
  const fresh = path.join(home.installed, `.${id}`);
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.cpSync(folder, fresh, { recursive: true, verbatimSymlinks: true });
  if (checksum(fresh) !== code) throw new Failed("The files changed while they were copied");
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(fresh, target);
  writeLock(home.lockFile, { ...lock, [id]: { source: from, version: manifest.version, rights, checksum: code } });
  fs.rmSync(path.join(home.incoming, id), { recursive: true, force: true });
  say(`installed ${id} ${manifest.version}`);
}

function read(folder: string): Manifest {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(path.join(folder, "plugin.json"), "utf8")); } catch (error) { throw new Failed(`plugin.json: ${error instanceof Error ? error.message : error}`); }
  const parsed = parseManifest(raw);
  if ("problems" in parsed) throw new Failed(`plugin.json: ${parsed.problems.join("; ")}`);
  return parsed.manifest;
}

/** A git address is fetched into one place per plugin, so tries don't pile up. */
async function fetchPlugin(source: string, target: string): Promise<{ folder: string; from: string }> {
  if (fs.existsSync(source)) return { folder: path.resolve(source), from: path.resolve(source) };
  const [address, ref] = source.split("#") as [string, string?];
  if (!/^(https:\/\/|git@|ssh:\/\/)/.test(address) || ref?.startsWith("-")) throw new Failed(`${source} is neither a folder nor a git address`);
  fs.rmSync(target, { recursive: true, force: true });
  await run("git", ["clone", "--quiet", "--depth", "1", ...(ref ? ["--branch", ref] : []), "--", address, target], { env: { GIT_TERMINAL_PROMPT: "0" } });
  const commit = (await run("git", ["-C", target, "rev-parse", "HEAD"])).output.trim();
  fs.rmSync(path.join(target, ".git"), { recursive: true });
  return { folder: target, from: `${address}#${commit}` };
}
