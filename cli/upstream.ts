/** T3 Code's own source at one version, clean, with only what the web page and the test server need. */
import fs from "node:fs";
import path from "node:path";
import { compareVersions } from "../shared/versions.ts";
import { CACHE, Failed, FETCH_MS, pnpm, ROOT, run, tell } from "./run.ts";

export interface Upstream { readonly repository: string; readonly tag: string; readonly commit: string }
const FILE = path.join(ROOT, "upstream.json");
export const pinned = () => JSON.parse(fs.readFileSync(FILE, "utf8")) as Upstream;
export const pin = (upstream: Upstream) => fs.writeFileSync(FILE, `${JSON.stringify(upstream, null, 2)}\n`);

const STORE = path.join(CACHE, "t3.git");
export const checkoutOf = (commit: string) => path.join(CACHE, "t3", commit.slice(0, 12));
const git = (...args: string[]) => run("git", ["-C", STORE, ...args], { env: { GIT_TERMINAL_PROMPT: "0" } });

/** The versions a repository has, the newest last. */
export async function releasesOf(repository: string): Promise<string[]> {
  const { output } = await run("git", ["-c", "http.lowSpeedLimit=1", "-c", "http.lowSpeedTime=15", "ls-remote", "--tags", "--refs", "--", repository, "v*"], { env: { GIT_TERMINAL_PROMPT: "0" }, most: FETCH_MS });
  return [...output.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+(?:-nightly\.[\d.]+)?)$/gm)].map(([, tag]) => tag!).sort(compareVersions);
}
const isNightly = (tag: string) => tag.includes("-nightly.");
async function newest(repository: string, nightly: boolean): Promise<string> {
  const tag = (await releasesOf(repository)).findLast((one) => isNightly(one) === nightly);
  if (tag === undefined) throw new Failed("T3 Code has no releases?");
  return tag;
}

/** The commit behind a tag, a branch, "newest" or "nightly" (the newest of those), asked from T3 Code's repository. */
export async function resolve(wanted: string, repository = pinned().repository): Promise<Upstream> {
  const ref = wanted === "newest" || wanted === "nightly" ? await newest(repository, wanted === "nightly") : wanted;
  if (!/^[\w./-]+$/.test(ref) || ref.startsWith("-")) throw new Failed(`"${ref}" is not a version`);
  const { output } = await run("git", ["ls-remote", repository, `refs/tags/${ref}`, `refs/tags/${ref}^{}`, `refs/heads/${ref}`]);
  // The line ending in ^{} is the commit behind an annotated tag.
  const lines = output.split("\n").map((line) => line.split("\t")).filter((line): line is [string, string] => line.length === 2 && /^[0-9a-f]{40}$/.test(line[0]!));
  const found = lines.find(([, name]) => name.endsWith("^{}")) ?? lines[0];
  if (!found) throw new Failed(`T3 Code has no version "${ref}". A preview or a build of your own has none; name one with --t3`);
  return { repository, tag: ref, commit: found[0] };
}

async function openStore(repository: string) {
  if (fs.existsSync(STORE)) return;
  fs.mkdirSync(CACHE, { recursive: true });
  await run("git", ["init", "--quiet", "--bare", STORE]);
  await git("remote", "add", "origin", repository);
  await git("config", "remote.origin.promisor", "true");
  await git("config", "remote.origin.partialclonefilter", "blob:none");
  // This copy is for reading. Nothing here may ever go to T3 Code.
  await git("config", "remote.origin.pushurl", "disabled://no-push");
}

/** Fetches one commit without history. Vendored references in .repos/ are left out: 290 MB nobody here reads. */
export async function fetchUpstream({ repository, commit }: Upstream): Promise<string> {
  const checkout = checkoutOf(commit);
  if (fs.existsSync(`${checkout}.ready`)) { fs.writeFileSync(`${checkout}.ready`, ""); return checkout; }
  await openStore(repository);
  await git("fetch", "--quiet", "--depth", "1", "--filter=blob:none", "origin", commit);
  await git("worktree", "prune");
  if (fs.existsSync(checkout)) await git("worktree", "remove", "--force", checkout);
  await git("worktree", "add", "--quiet", "--no-checkout", "--detach", checkout, commit);
  await run("git", ["-C", checkout, "sparse-checkout", "set", "--no-cone", "/*", "!/.repos/"]);
  await run("git", ["-C", checkout, "checkout", "--quiet"]);
  await install(checkout);
  fs.writeFileSync(`${checkout}.ready`, "");
  return checkout;
}

/** No install scripts: nothing T3 Code depends on runs here before the build asks for it. */
async function install(checkout: string) {
  const version = /pnpm@([\d.]+)/.exec(fs.readFileSync(path.join(checkout, "package.json"), "utf8"))?.[1];
  await pnpm(["install", "--frozen-lockfile", "--ignore-scripts", "--config.engine-strict=false", ...["@t3tools/web...", "t3...", "@t3tools/monorepo", "@t3tools/scripts..."].flatMap((name) => ["--filter", name])], { cwd: checkout, ...(version ? { version } : {}) });
}

/** What T3 Code changed in some files between two commits. */
export async function changesIn(files: readonly string[], from: string, to: string): Promise<string> {
  await openStore(pinned().repository);
  await git("fetch", "--quiet", "--depth", "1", "--filter=blob:none", "origin", from, to);
  return (await git("diff", from, to, "--", ...files)).output;
}

export const DAY = 86_400_000;
/** A checkout is about 2 GB, so the ones nobody used for a day go. Where that fails, it is said, and the work goes on. */
export async function cleanUp(keep: readonly Upstream[], folder = path.join(CACHE, "t3")) {
  const kept = keep.map(({ commit }) => path.basename(checkoutOf(commit)));
  let isLess = false;
  try {
    for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
      const ready = path.join(folder, `${name}.ready`), used = fs.statSync(ready, { throwIfNoEntry: false })?.mtimeMs;
      if (name.endsWith(".ready") || kept.includes(name) || used === undefined || Date.now() - used < DAY) continue;
      fs.rmSync(ready);
      await git("worktree", "remove", "--force", path.join(folder, name));
      isLess = true;
    }
    if (isLess) await pnpm(["store", "prune"]);
  } catch (error) { tell(`note  not everything old could be removed from ${folder}: ${error instanceof Error ? error.message : String(error)}`); }
}
