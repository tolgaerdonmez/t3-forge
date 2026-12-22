/** Every check, cheap ones first. The first failure ends the run. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { checkContract } from "./build.ts";
import { pageFor } from "./pages.ts";
import { CACHE, Failed, pnpm, ROOT, step } from "./run.ts";
import { checkoutOf, fetchUpstream, type Upstream } from "./upstream.ts";

export const GROUPS = ["unit", "contract", "api", "behaviour", "looks"] as const;
export type Group = (typeof GROUPS)[number];

/** Shows a failed program's output, and nothing of a good one's. */
function program(command: string, args: string[], env: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Failed(output))));
  });
}
const PLAYWRIGHT = path.join(ROOT, "node_modules/@playwright/test/cli.js"), BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(CACHE, "browsers");
const playwright = (args: string[], env?: Record<string, string>) => program(process.execPath, [PLAYWRIGHT, "test", ...args], { PLAYWRIGHT_BROWSERS_PATH: BROWSERS, ...env });
/** Playwright and its headless browser, kept in this folder. Nothing to do from the second time on. */
export async function prepareBrowser(): Promise<string> {
  if (!fs.existsSync(PLAYWRIGHT)) await step("Playwright", () => pnpm(["install", "--frozen-lockfile", "--ignore-scripts"], { cwd: ROOT }));
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules/@playwright/test/package.json"), "utf8")) as { version: string }, done = path.join(BROWSERS, `.ready-${version}`);
  if (!fs.existsSync(done)) {
    await step("a headless browser", () => program(process.execPath, [PLAYWRIGHT, "install", "--only-shell", "chromium"], { PLAYWRIGHT_BROWSERS_PATH: BROWSERS }));
    fs.writeFileSync(done, "");
  }
  return BROWSERS;
}

export async function runChecks(upstream: Upstream, groups: readonly Group[] = GROUPS): Promise<void> {
  const has = (group: Group) => groups.includes(group), needsT3 = has("behaviour") || has("looks");
  await Promise.all([
    (has("contract") || needsT3) && step(`T3 Code ${upstream.tag} (${upstream.commit.slice(0, 10)})`, () => fetchUpstream(upstream)),
    (has("api") || needsT3) && prepareBrowser(),
  ]);
  await Promise.all([
    has("unit") && step("unit", () => program(process.execPath, ["--test", "tests/unit/*.test.ts"])),
    has("contract") && step("contract", () => checkContract(checkoutOf(upstream.commit))),
    has("api") && step("plugin API, without T3 Code", () => playwright(["--project=api"])),
  ]);
  if (!needsT3) return;
  const [ours, plain] = await Promise.all([step("page with the host", () => pageFor(upstream.commit)), step("T3 Code's own page", () => pageFor(upstream.commit, { plain: true }))]);
  // Pictures from another computer never match here: outside GitHub's Linux the first run makes its own.
  const first = has("looks") && process.platform !== "linux" && !fs.existsSync(path.join(CACHE, "looks"));
  if (first) console.log("      first run on this computer: its pictures are kept to compare with from now on");
  await step([has("behaviour") && "behaviour", has("looks") && "looks"].filter(Boolean).join(" and "), () =>
    playwright([...(has("behaviour") ? ["--project=behaviour"] : []), ...(has("looks") ? ["--project=looks"] : []), ...(first ? ["--update-snapshots=missing"] : [])], { CHECK_T3: checkoutOf(upstream.commit), CHECK_OURS: ours, CHECK_PLAIN: plain }));
}
