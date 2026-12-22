/** Somebody else's plugin. Nothing runs before the user agreed to exactly these files. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { checksum, readLock, writeLock } from "../../hub/lock.ts";
import { describeRights, isPluginId, parseManifest } from "../../shared/manifest.ts";
import { Failed, run } from "../run.ts";

export default async function install(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { agree: { type: "string" }, as: { type: "string" } } }), [source] = positionals;
  if (source === undefined) throw new Failed("install <folder or git address> [--as <name>] [--agree <code>]");
  const home = new Home(), { folder, from } = await fetchPlugin(source);
  const id = values.as ?? path.basename(source.replace(/[#/]+$/, "").replace(/#.*$/, ""), ".git").toLowerCase();
  if (!isPluginId(id)) throw new Failed(`"${id}" can't be a plugin's name. Give it one: --as <name>`);
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(path.join(folder, "plugin.json"), "utf8")); } catch (error) { throw new Failed(`plugin.json: ${error instanceof Error ? error.message : error}`); }
  const parsed = parseManifest(raw);
  if ("problems" in parsed) throw new Failed(`plugin.json: ${parsed.problems.join("; ")}`);
  const { manifest } = parsed, rights = describeRights(manifest), code = checksum(folder), short = code.slice(0, 12);
  const lock = readLock(home.lockFile), before = lock[id], target = path.join(home.installed, id);

  if (values.agree !== short) {
    console.log(`${manifest.title} ${manifest.version}, from ${from}\n${rights.map((right) => `  ${before && !before.rights.includes(right) ? "NEW: " : ""}${right}`).join("\n") || "  asks for nothing"}`);
    if (manifest.server) console.log(`\nIts program starts with ${manifest.server} and can do everything you can. Read all of it first.`);
    if (before && fs.existsSync(target)) console.log(`\n${(await run("git", ["diff", "--no-index", "--", target, folder], { allowFail: true })).output.trim() || "No file differs from the installed one."}`);
    console.log(`\nThe files: ${folder}\nNothing is installed yet. After reading them:\n  install ${source} ${values.as ? `--as ${id} ` : ""}--agree ${short}`);
    if (values.agree !== undefined) throw new Failed("\nThe files are other ones than those you agreed to.");
    return;
  }
  if (fs.existsSync(path.join(home.own, id))) console.log(`note  your own plugin "${id}" hides this one`);
  const fresh = path.join(home.installed, `.${id}`);
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.cpSync(folder, fresh, { recursive: true });
  if (checksum(fresh) !== code) throw new Failed("The files changed while they were copied");
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(fresh, target);
  writeLock(home.lockFile, { ...lock, [id]: { source: from, version: manifest.version, rights, checksum: code } });
  console.log(`installed ${id} ${manifest.version}`);
}

async function fetchPlugin(source: string): Promise<{ folder: string; from: string }> {
  if (fs.existsSync(source)) return { folder: path.resolve(source), from: path.resolve(source) };
  const [address, ref] = source.split("#") as [string, string?];
  if (!/^(https:\/\/|git@|ssh:\/\/)/.test(address) || ref?.startsWith("-")) throw new Failed(`${source} is neither a folder nor a git address`);
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "plugin-")), "files");
  await run("git", ["clone", "--quiet", "--depth", "1", ...(ref ? ["--branch", ref] : []), "--", address, folder], { env: { GIT_TERMINAL_PROMPT: "0" } });
  const commit = (await run("git", ["-C", folder, "rev-parse", "HEAD"])).output.trim();
  fs.rmSync(path.join(folder, ".git"), { recursive: true });
  return { folder, from: `${address}#${commit}` };
}
