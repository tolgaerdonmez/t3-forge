/**
 * What is new out there, for whoever set this up: a newer version of this project, and of installed mods. Asked from the addresses
 * they came from and from nowhere else, once a day, with git, which sends nothing about the user. Nothing of it runs by being found.
 */
import fs from "node:fs";
import path from "node:path";
import type { Home } from "../hub/home.ts";
import { NAME } from "../shared/brand.ts";
import type { Blocked, ForgeNews } from "../shared/protocol.ts";
import { blockedNow, compareVersions } from "../shared/versions.ts";
import { FETCH_MS, ROOT, run } from "./run.ts";
import { DAY, releasesOf, type Upstream } from "./upstream.ts";

export interface News { readonly lookedAt: string; readonly forge: ForgeNews | null; /** By mod: what was seen at its address. */ readonly mods?: Readonly<Record<string, string>>; readonly modsLookedAt?: string; /** By mod: a newer one that can't be installed here. */ readonly refused?: Readonly<Record<string, Blocked>> }
export const readNews = (home: Home): News | null => { try { return JSON.parse(fs.readFileSync(home.news, "utf8")) as News; } catch { return null; } };
export function writeNews(home: Home, more: Partial<News>) {
  const news: News = { lookedAt: new Date(0).toISOString(), forge: null, ...readNews(home), ...more };
  home.make();
  fs.writeFileSync(`${home.news}.new`, `${JSON.stringify(news, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(`${home.news}.new`, home.news);
}
export const isOld = (lookedAt: string | undefined) => !(Date.now() - Date.parse(lookedAt ?? "") < DAY);

/** As it lies there now, which after an upgrade isn't what this process runs. */
export const ownVersion = (root = ROOT) => (JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }).version;
const git = (root: string, ...args: string[]) => run("git", ["-c", "http.lowSpeedLimit=1", "-c", "http.lowSpeedTime=15", "-C", root, ...args], { env: { GIT_TERMINAL_PROMPT: "0" }, most: FETCH_MS });

/** The newest release after ours, or null. A copy without an address, or a network that is down, has no news: `isSure` is false then. */
export async function newerForge(root = ROOT): Promise<{ readonly isSure: boolean; readonly found: ForgeNews | null }> {
  const now = ownVersion(root);
  try {
    const origin = (await git(root, "remote", "get-url", "origin")).output.trim(), tag = (await releasesOf(origin)).findLast((one) => !one.includes("-"));
    if (tag === undefined || compareVersions(tag, now) <= 0) return { isSure: true, found: null };
    // Its files come into git's own store, where nothing runs, to read which T3 Code it was made for.
    await git(root, "fetch", "--quiet", "--no-tags", "origin", `refs/tags/${tag}:refs/tags/${tag}`);
    // A release stands on the project's own branch. A tag somebody put elsewhere is none.
    await git(root, "fetch", "--quiet", "--no-tags", "origin", "HEAD");
    await git(root, "merge-base", "--is-ancestor", `refs/tags/${tag}`, "FETCH_HEAD");
    const [upstream, changelog] = await Promise.all(["upstream.json", "CHANGELOG.md"].map(async (file) => (await git(root, "show", `${tag}:${file}`)).output));
    return { isSure: true, found: { version: tag.slice(1), t3: (JSON.parse(upstream!) as Upstream).tag, changes: changesSince(changelog!, now) } };
  } catch { return { isSure: false, found: null }; }
}
/** The entries after that version. */
export function changesSince(changelog: string, version: string): string {
  const entries = changelog.split(/^(?=## )/m).slice(1), old = entries.findIndex((entry) => compareVersions(/^## ([\d.]+)/.exec(entry)?.[1] ?? "0", version) <= 0);
  return entries.slice(0, old < 0 ? 1 : old).join("").trim().slice(0, 4000);
}

/** What was found before. One that was brought since is no news. */
export const knownForge = (home: Home): ForgeNews | null => { const forge = readNews(home)?.forge; return forge && compareVersions(forge.version, ownVersion()) > 0 ? forge : null; };
/** Asks if a day has passed, or at once with `isDue`. Offline it stays quiet and tries again the next time. `isSure`: it was asked. */
export async function look(home: Home, isDue = false): Promise<{ readonly isSure: boolean; readonly news: ForgeNews | null }> {
  const forge = knownForge(home);
  if (!isDue && !isOld(readNews(home)?.lookedAt)) return { isSure: true, news: forge };
  const { isSure, found } = await newerForge();
  if (!isSure) return { isSure, news: forge };
  const news = found && forge?.failed && forge.version === found.version ? { ...forge, ...found } : found;
  writeNews(home, { lookedAt: new Date().toISOString(), forge: news });
  return { isSure, news };
}

/** Newer mods that can't come yet, as far as the last look knows. */
export const blockedIn = (home: Home) => blockedNow(readNews(home)?.refused, ownVersion(), knownForge(home), Date.parse(readNews(home)?.lookedAt ?? "") > 0);
/** Said the same way wherever it is said. */
export const triedAnd = ({ version, isFault }: ForgeNews) => `${NAME} ${version} ${isFault ? "has a fault" : "was tried here and didn't work"}`;
export function describeBlocked({ version, needs, why, isOut }: Blocked): string {
  if (needs === undefined) return `its version ${version} can't be installed here: ${why}`;
  return `its version ${version} can't come yet: it needs ${NAME} ${needs} or newer${{ yes: ", which is out. Bring that first", no: ", which isn't out yet", failed: ", and the one that is out didn't work here", unknown: "" }[isOut ?? "unknown"]}`;
}
