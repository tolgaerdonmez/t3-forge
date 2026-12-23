/** Makes the release that CHANGELOG.md names, once: its first entry without "not released yet" is one. */
import fs from "node:fs";
import path from "node:path";
import { ROOT, run } from "../../cli/run.ts";

/** Null: there is none to make. */
export function releaseOf(version: string, changelog: string): { readonly tag: string; readonly notes: string } | null {
  const top = /^## (\S+)(, not released yet)?\n([^]*?)(?=^## |$(?![^]))/m.exec(changelog);
  if (top?.[1] !== version) throw new Error(`CHANGELOG.md begins with ${top?.[1]}, package.json says ${version}`);
  return top[2] ? null : { tag: `v${version}`, notes: top[3]!.trim() };
}

if (import.meta.main) {
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { version: string }, release = releaseOf(version, fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8"));
  if (!release) console.log(`${version} isn't released yet`);
  else if ((await run("git", ["ls-remote", "origin", `refs/tags/${release.tag}`])).output.trim() !== "") console.log(`${release.tag} is out already`);
  else console.log((await run("gh", ["release", "create", release.tag, "--target", process.env.GITHUB_SHA!, "--title", release.tag, "--notes", release.notes])).output);
}
