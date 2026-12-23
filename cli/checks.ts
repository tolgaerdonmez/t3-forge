/** Every check, cheap ones first. The first failure ends the run. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type DesktopApp, desktopApp } from "../tests/support/desktop/app.ts";
import { checkContract } from "./build.ts";
import { pageFor } from "./pages.ts";
import { CACHE, Failed, pnpm, ROOT, step, tell } from "./run.ts";
import { checkoutOf, fetchUpstream, type Upstream } from "./upstream.ts";

export const GROUPS = ["unit", "contract", "api", "behaviour", "same", "looks"] as const;
export type Group = (typeof GROUPS)[number];
const IN_T3 = ["behaviour", "same", "looks"] as const satisfies readonly Group[];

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
/** Playwright and its headless browser, kept in this folder. Nothing to do from the second time on. */
export async function prepareBrowser(): Promise<string> {
  // A newer version of this project may want another one.
  const versionIn = (file: string) => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { version?: string; devDependencies?: Record<string, string> }) : {}), wanted = versionIn(path.join(ROOT, "package.json")).devDependencies!["@playwright/test"];
  if (versionIn(path.join(ROOT, "node_modules/@playwright/test/package.json")).version !== wanted) await step("Playwright", () => pnpm(["install", "--frozen-lockfile", "--ignore-scripts"], { cwd: ROOT }));
  const done = path.join(BROWSERS, `.ready-${wanted}`);
  if (!fs.existsSync(done)) {
    await step("a headless browser", () => program(process.execPath, [PLAYWRIGHT, "install", "--only-shell", "chromium"], { PLAYWRIGHT_BROWSERS_PATH: BROWSERS }));
    fs.writeFileSync(done, "");
  }
  return BROWSERS;
}

/** Checks in a browser that said no. */
export class Red extends Failed {
  readonly failures: readonly { readonly group: string; readonly name: string }[];
  constructor(message: string, failures: Red["failures"]) { super(message); this.failures = failures; }
}
interface Suite { readonly title: string; readonly suites?: Suite[]; readonly specs?: { readonly title: string; readonly ok: boolean; readonly tests: { readonly projectName: string }[] }[] }
const failuresIn = (suite: Suite): Red["failures"] => [
  ...(suite.specs ?? []).filter((spec) => !spec.ok).map((spec) => ({ group: spec.tests[0]?.projectName ?? "", name: spec.title })),
  ...(suite.suites ?? []).flatMap(failuresIn),
];
export async function inBrowser(groups: readonly (Group | "pictures")[], env: Record<string, string> = {}, args: readonly string[] = []): Promise<void> {
  const result = path.join(CACHE, `result-${process.pid}-${groups.join("-")}.json`), projects = groups.flatMap((group) => (group === "behaviour" && (env.CHECK_DESKTOP_APP ?? "null") !== "null" ? [group, "browser"] : [group]));
  try { await program(process.execPath, [PLAYWRIGHT, "test", ...projects.map((name) => `--project=${name}`), ...args], { PLAYWRIGHT_BROWSERS_PATH: BROWSERS, CHECK_RESULT: result, ...env }); }
  catch (error) {
    if (!fs.existsSync(result) || !(error instanceof Error)) throw error;
    throw new Red(error.message, (JSON.parse(fs.readFileSync(result, "utf8")) as { suites: Suite[] }).suites.flatMap(failuresIn));
  } finally { fs.rmSync(result, { force: true }); }
}

/** Waits for all of them even when one fails, so nothing goes on in the background. */
async function sideBySide(...works: (Promise<unknown> | false)[]) {
  const [first, ...others] = (await Promise.allSettled(works)).filter((one) => one.status === "rejected");
  // Each says why: on GitHub nobody can ask the second one.
  for (const { reason } of others) tell(reason instanceof Error ? reason.message : String(reason));
  if (first) throw first.reason;
}
/** The type check takes every core and over 4 GB. Beside it on a small computer, like GitHub's, others run out of their time. */
async function besideOrInTurn(works: (() => Promise<unknown>)[]) {
  if (os.availableParallelism() >= 8) return sideBySide(...works.map((work) => work()));
  let before: Promise<unknown> = Promise.resolve();
  await sideBySide(...works.map((work) => (before = before.catch(() => {}).then(work))));
}

const LOOKS = path.join(CACHE, "looks");
export async function runChecks(upstream: Upstream, groups: readonly Group[] = GROUPS): Promise<void> {
  const has = (group: Group) => groups.includes(group), late = IN_T3.filter(has), needsT3 = late.length > 0;
  await sideBySide(
    (has("contract") || needsT3) && step(`T3 Code ${upstream.tag} (${upstream.commit.slice(0, 10)})`, () => fetchUpstream(upstream)),
    (has("api") || needsT3) && prepareBrowser(),
  );
  await besideOrInTurn([
    has("unit") && (() => step("unit", () => program(process.execPath, ["--test", "--test-timeout=20000", "--test-force-exit", "tests/unit/*.test.ts"]))),
    has("contract") && (() => step("contract", () => checkContract(checkoutOf(upstream.commit)))),
    has("api") && (() => step("mod API, without T3 Code", () => inBrowser(["api"]))),
  ].filter((work) => work !== false));
  if (!needsT3) return;
  let ours = "", plain = "", desktop: DesktopApp | null = null;
  const builds = [() => step("page with the host", async () => { ours = await pageFor(upstream.commit); }), () => step("T3 Code's own page", async () => { plain = await pageFor(upstream.commit, { plain: true }); })];
  // One build takes up to 4 GB.
  const inTurn = async () => { for (const one of builds) await one(); };
  await sideBySide(has("behaviour") && step("T3 Code's desktop window", async () => { desktop = await desktopApp(checkoutOf(upstream.commit)); }), ...(os.totalmem() < 12e9 ? [inTurn()] : builds.map((one) => one())));
  // Pictures from another computer never match here: outside GitHub's Linux the first run makes its own.
  const first = has("looks") && process.platform !== "linux" && !fs.existsSync(LOOKS);
  if (first) tell("      first run on this computer: its pictures are kept to compare with from now on");
  if (has("behaviour") && !desktop) tell("      on Linux the behaviour checks run in a browser; GitHub runs them in the desktop window, too");
  await step(late.join(", "), () => inBrowser(late, { CHECK_DESKTOP_APP: JSON.stringify(desktop), CHECK_T3: checkoutOf(upstream.commit), CHECK_OURS: ours, CHECK_PLAIN: plain }, first ? ["--update-snapshots=missing"] : []));
}
/** The next run makes new ones. */
export const forgetLooks = () => { if (process.platform !== "linux") fs.rmSync(LOOKS, { recursive: true, force: true }); };
