/** What installed mods have become, where they came from. A new version waits like any other question; nothing of it runs before. */
import fs from "node:fs";
import path from "node:path";
import { ask, decline, mark, readAsks, readManifest } from "../hub/asks.ts";
import type { Home } from "../hub/home.ts";
import { checksum, type Locked, readLock } from "../hub/lock.ts";
import { visible } from "../shared/manifest.ts";
import type { Ask, Blocked } from "../shared/protocol.ts";
import { compareVersions } from "../shared/versions.ts";
import { fetchMod } from "./fetch-mod.ts";
import { ownVersion, readNews, writeNews } from "./news.ts";
import { FETCH_MS, ROOT, run } from "./run.ts";

export const updatesIn = (home: Home): Ask[] => Object.values(readAsks(home)).filter(({ before }) => before !== undefined);
export const newRights = ({ rights, before }: Ask) => rights.filter((right) => !before?.rights.includes(right));

/** Files that came, went or changed. What the mod names itself comes first: the question shows only some, and a hundred others would hide them. */
function changed(from: string, to: string): string[] {
  const read = (root: string) => new Map((fs.existsSync(root) ? fs.readdirSync(root, { recursive: true, withFileTypes: true }) : []).filter((one) => one.isFile()).map((one) => { const file = path.join(one.parentPath, one.name); return [path.relative(root, file).split(path.sep).join("/"), fs.readFileSync(file, "base64")]; }));
  const old = read(from), now = read(to);
  const { server, places } = readManifest(to), named = ["mod.json", server, ...Object.values(places)], order = (file: string) => { const at = named.indexOf(file); return at < 0 ? named.length : at; };
  return [...new Set([...old.keys(), ...now.keys()])].filter((file) => old.get(file) !== now.get(file)).sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1)).map(visible);
}
/** Where a mod is now: a commit at its address, or the files that come with this project. Null: nowhere to ask. */
async function placeOf({ source, ref }: Locked) {
  const [, bundled] = /^this project, (mods\/[a-z0-9-]+)$/.exec(source) ?? [], [, address, commit, inner] = /^(.+)#([0-9a-f]{40})(?:, (.+))?$/.exec(source) ?? [];
  if (bundled) { const folder = path.join(ROOT, bundled); return fs.existsSync(folder) ? { at: checksum(folder), fetch: async () => ({ folder, source, isOurs: true, clear: () => {} }) } : null; }
  if (!address) return null;
  const { output } = await run("git", ["-c", "http.lowSpeedLimit=1", "-c", "http.lowSpeedTime=15", "ls-remote", "--", address, ...(ref ? [`refs/heads/${ref}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`] : ["HEAD"])], { env: { GIT_TERMINAL_PROMPT: "0" }, most: FETCH_MS });
  const lines = output.split("\n").filter((line) => /^[0-9a-f]{40}\t/.test(line)), at = (lines.find((line) => line.endsWith("^{}")) ?? lines[0])?.slice(0, 40);
  return at === undefined || at === commit ? null : { at, fetch: (home: Home) => fetchMod(`${address}${ref ? `#${ref}` : ""}`, inner, home) };
}

/** Why it can't come, from its own mod.json, which a stranger wrote. */
function refusalOf(folder: string, error: unknown): Blocked {
  let raw: { version?: unknown; forge?: unknown } = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8")) as typeof raw; } catch { /* that is why, then */ }
  const needs = /^>=(\d[\d.]{0,20})$/.exec(String(raw.forge))?.[1];
  return { version: typeof raw.version === "string" ? visible(raw.version.slice(0, 20)) : "?", why: visible((error instanceof Error ? error.message : String(error)).slice(0, 200)), ...(needs !== undefined && compareVersions(needs, ownVersion()) > 0 ? { needs } : {}) };
}

/** `quiet`: found by itself, so it is only told in T3 Code's settings. Gives back whom it couldn't ask. */
export async function lookForMods(home: Home, quiet: boolean): Promise<readonly string[]> {
  const seen: Record<string, string> = { ...readNews(home)?.mods }, unreachable: string[] = [], refused: Record<string, Blocked> = {}, before = readNews(home)?.refused ?? {};
  for (const [id, locked] of Object.entries(readLock(home.lockFile))) {
    try {
      const place = await placeOf(locked);
      // Answered, or it still waits.
      if (place === null || seen[id] === place.at) continue;
      const found = await place.fetch(home);
      try {
        let asked: Ask;
        // Looked at again the next time: a newer version of this project may take it.
        try { asked = ask(home, id, found.folder, found.source, found.isOurs); } catch (error) { refused[id] = refusalOf(found.folder, error); continue; }
        if (asked.checksum === locked.checksum) decline(home, id);
        else mark(home, id, { quiet, files: changed(path.join(home.installed, id), path.join(home.incoming, id)), ...(locked.ref ? { ref: locked.ref } : {}) });
      } finally { found.clear(); }
      seen[id] = place.at;
    } catch { unreachable.push(id); if (Object.hasOwn(before, id)) refused[id] = before[id]!; }
  }
  if (!quiet) for (const { id } of updatesIn(home)) mark(home, id, { quiet });
  // Offline isn't the day's look.
  writeNews(home, { mods: seen, refused, ...(unreachable.length === 0 || unreachable.length < Object.keys(readLock(home.lockFile)).length ? { modsLookedAt: new Date().toISOString() } : {}) });
  return unreachable;
}
