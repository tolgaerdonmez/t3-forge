/** Brings somebody else's plugin. It runs only after the user's yes in T3 Code's window. A question here could be answered by an agent, too. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { isInnerPath, isPluginId } from "../../shared/manifest.ts";
import type { Ask, Drawers, PluginInfo } from "../../shared/protocol.ts";
import { answer, Failed, pluginsOf, ROOT, run, say } from "../run.ts";
import { askHub } from "../service/service.ts";
import { standsBack } from "../state.ts";

const USAGE = "install <name | ./folder | git address>. More: node cli/main.ts install --help";
export default async function install(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { folder: { type: "string" }, as: { type: "string" } } }), [given] = positionals;
  if (given === undefined) throw new Failed(USAGE, `From this project there are: ${pluginsOf(ROOT).map((one) => path.basename(one)).join(", ")}`);
  const home = new Home().make(), found = await find(given, values.folder, home), id = (values.as ?? found.id).toLowerCase();
  try {
    if (!isPluginId(id)) throw new Failed(`"${id}" can't be a plugin's name`, `Give it one of small letters, digits and dashes: install ${given} --as <name>`);
    let asked: Ask;
    try { asked = ask(home, id, found.folder, found.source, found.isOurs); } catch (error) { throw new Failed(error instanceof Error ? error.message : String(error), "Only whoever wrote the plugin can repair this"); }
    await question(home, asked);
  } finally { found.clear(); }
}

async function question(home: Home, asked: Ask) {
  const files = path.join(home.incoming, asked.id), target = path.join(home.installed, asked.id);
  // Apart, so a version can't pass for the origin.
  say(`${asked.title}, version ${asked.version}\nfrom ${asked.source}\n${asked.rights.map((right) => `  ${asked.before && !asked.before.rights.includes(right) ? "NEW: " : ""}${right}`).join("\n") || "  asks for nothing"}\n\n${asked.warning}`);
  if (asked.before && fs.existsSync(target)) say(`\n${(await run("git", ["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--", target, files], { allowFail: true })).output.trim() || "No file differs from the installed one."}`);
  say(`\nIts files, not installed yet: ${files}`);
  if (fs.existsSync(path.join(home.own, asked.id))) say(`note  your own plugin "${asked.id}" hides this one`);
  const [drawers, listed] = await Promise.all([askHub<Drawers>(home, "/draws"), askHub<PluginInfo[]>(home, "/plugins")]);
  const waits = standsBack(asked.id, asked.wants ?? [], typeof drawers === "object" ? drawers : null, new Map(Array.isArray(listed) ? listed.map(({ id, title }) => [id, title]) : []));
  for (const { why, command } of waits) say(`note  ${why} So it shows nothing there after the yes, until the user chooses it in T3 Code's filter button, or: ${command}`);
  const windows = await askHub<number>(home, "/windows"), isSeen = typeof windows === "number" && windows > 0;
  const next = { who: "user", what: `Read the files in ${files} and tell the user in plain words what this plugin does and may do. ${isSeen ? "" : "T3 Code's window doesn't show the page with the plugins yet: `status` says what is missing. "}Then the user presses "${asked.before ? "Update" : "Install"} “${asked.title}”?" at the bottom of T3 Code's sidebar. There is no command for that yes: it is theirs. \`status\` tells whether they pressed; if it neither waits nor is installed, they said no`, command: "node cli/main.ts status --json" };
  say(`\nNext, by the user: ${next.what}`);
  answer({ ok: true, state: "waiting", files, ...asked, standsBack: waits, next });
}

interface Found { readonly folder: string; readonly source: string; readonly isOurs?: boolean; readonly id: string; readonly clear: () => void }
async function find(given: string, inner: string | undefined, home: Home): Promise<Found> {
  // One of this project's own, by its name.
  if (isPluginId(given)) {
    const folder = path.join(ROOT, "plugins", given);
    if (!fs.existsSync(folder)) throw new Failed(`This project has no plugin "${given}"`, `It has ${pluginsOf(ROOT).map((one) => path.basename(one)).join(", ")}. A folder needs a slash: ./${given}`);
    return { folder, source: `this project, plugins/${given}`, isOurs: true, id: given, clear: () => {} };
  }
  if (inner !== undefined && !isInnerPath(inner)) throw new Failed(`"${inner}" is no folder inside a repository`);
  if (fs.existsSync(given)) {
    const root = path.resolve(given), folder = inside(root, inner);
    return { folder, source: folder, id: path.basename(folder), clear: () => {} };
  }
  // The address a browser shows for a folder of a repository.
  const [, repository, treeRef, treeFolder] = /^(https:\/\/[^/]+\/[^#]+?)\/(?:-\/)?tree\/([^/#]+)\/([^#]+?)\/*$/.exec(given) ?? [], [plain, hash] = given.split("#") as [string, string?];
  const address = repository ?? plain, ref = treeRef ?? hash, sub = inner ?? treeFolder;
  if (!/^(https:\/\/|git@|ssh:\/\/)/.test(address) || ref?.startsWith("-") || (sub !== undefined && !isInnerPath(sub))) throw new Failed(`"${given}" is neither a plugin of this project, nor a folder, nor a git address`, USAGE);
  const clone = path.join(home.incoming, ".fetched"), clear = () => fs.rmSync(clone, { recursive: true, force: true });
  clear();
  fs.mkdirSync(home.incoming, { recursive: true, mode: 0o700 });
  try {
    await run("git", ["clone", "--quiet", "--depth", "1", ...(ref ? ["--branch", ref] : []), "--", address, clone], { env: { GIT_TERMINAL_PROMPT: "0" } })
      .catch((error: Error) => { throw new Failed(error.message, "Check the address, and that this computer may read it"); });
    const commit = (await run("git", ["-C", clone, "rev-parse", "HEAD"])).output.trim(), folder = inside(clone, sub);
    return { folder, source: `${address}#${commit}${sub ? `, ${sub}` : ""}`, id: path.basename(sub ?? address.replace(/\/+$/, ""), ".git"), clear };
  } catch (error) { clear(); throw error; }
}

/** The plugin's folder, or an answer with the ones that are there. */
function inside(root: string, inner: string | undefined): string {
  const folder = path.join(root, inner ?? "."), real = fs.existsSync(folder) ? fs.realpathSync(folder) : null, start = fs.realpathSync(root);
  // A link in the repository could lead to any folder of the user's.
  if (real !== null && real !== path.join(start, inner ?? ".")) throw new Failed(`${inner} leads somewhere else`);
  if (real !== null && fs.existsSync(path.join(real, "plugin.json"))) return real;
  const others = pluginsOf(root).map((one) => path.relative(root, one).split(path.sep).join("/"));
  throw new Failed(`There is no plugin.json in ${inner ?? "that folder"}`, others.length > 0 ? `Plugins are in ${others.join(", ")}. Name one: --folder ${others[0]}` : "Ask whoever wrote it where the plugin is");
}
