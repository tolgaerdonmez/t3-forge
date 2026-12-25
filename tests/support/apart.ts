/**
 * A T3 Code server for one check alone, with an invented project in git whose agents got their worktrees from T3 Code itself.
 * For what would be in the way of the others: more threads, more projects, messages to agents.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import { pageFor } from "../../cli/pages.ts";
import { CACHE } from "../../cli/run.ts";
import type { ThreadInfo } from "../../shared/protocol.ts";
import { checkoutOf, pinned } from "../../cli/upstream.ts";
import { Desk, T3Page } from "./desk.ts";
import { startFront } from "./front.ts";
import { SIGNED_IN, signIn } from "./setup.ts";
import { startT3, t3Command } from "./t3.ts";

/** By branch. */
const TITLES = { "dark-mode": "Dark mode", checkout: "Checkout" };
const until = async <T>(what: string, find: () => Promise<T | null | undefined | false>): Promise<T> => { for (const end = Date.now() + 40_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200))) { const found = await find().catch(() => null); if (found) return found; } throw new Error(`${what} never came`); };

export interface Apart { /** The server's own, with its settings and what its agents keep. */ readonly home: string; readonly folder: string; readonly trees: Record<string, string>; readonly threads: Record<string, string>; readonly heard: ThreadInfo[]; readonly desk: Desk; open(): Promise<{ page: Page; t3: T3Page; show(branch: keyof typeof TITLES): Promise<void> }>; ask(...args: string[]): Promise<string>; close(): Promise<void> }

export async function startApart(): Promise<Apart> {
  // In a run of the checks, the version under check: building another one here would push its page out of the cache.
  const { CHECK_T3, CHECK_OURS, CHECK_PLAIN } = process.env, { commit } = pinned();
  const checkout = CHECK_T3 ?? checkoutOf(commit), ours = CHECK_OURS ?? (await pageFor(commit)), plain = CHECK_PLAIN ?? (await pageFor(commit, { plain: true }));
  const t3 = await startT3(checkout, (fresh, home) => signIn(checkout, plain, fresh, home), { first: ["Ideas for spring", "showcase"] });
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "apart-"))), folder = path.join(root, "shop"), desk = new Desk(), ask = (...args: string[]) => t3Command(checkout, t3.home, args);
  fs.mkdirSync(folder);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Sam", "-c", "user.email=sam@example.org", "-c", "core.hooksPath=/dev/null", "-C", folder, ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  git("init", "-q", "-b", "main"); git("commit", "-q", "--allow-empty", "-m", "Start the shop");
  await ask("project", "remove", path.join(CACHE, "test/stage/project"), "--force");
  await ask("project", "add", folder);
  const threads: Record<string, string> = {}, trees: Record<string, string> = {};
  for (const [branch, title] of Object.entries(TITLES)) {
    const { threadId } = JSON.parse(await ask("thread", "start", folder, "Go", "--title", title, "--provider", "replay", "--model", "showcase", "--worktree", "main", "--branch", branch, "--json")) as { threadId: string };
    threads[branch] = threadId;
    trees[branch] = await until(`the worktree of ${branch}`, async () => git("worktree", "list", "--porcelain").split("\n\n").find((block) => block.includes(`branch refs/heads/${branch}`))?.split("\n")[0]?.slice("worktree ".length));
  }
  await until("the agents' answers", async () => (JSON.parse(await ask("thread", "list", "--project", folder, "--json")) as { status: string }[]).every(({ status }) => status === "completed"));
  const front = await startFront(ours, t3.port);
  await desk.startHub(front.origins);
  front.connect({ hub: desk.hubUrl, key: desk.key, proof: desk.proof });
  const { auth } = (await (await fetch(`http://127.0.0.1:${t3.port}/api/auth/session`)).json()) as { auth: { sessionCookieName: string } };
  const kept = JSON.parse(fs.readFileSync(path.join(t3.home, SIGNED_IN), "utf8")) as { cookies: { name: string }[] }, state = { ...kept, cookies: kept.cookies.map((cookie) => ({ ...cookie, name: auth.sessionCookieName })) };
  let browser: Browser | null = null;
  /** What T3 Code's page told the hub last. */
  const heard: ThreadInfo[] = [];
  return {
    home: t3.home, folder, trees, threads, heard, desk, ask,
    async open() {
      browser ??= await chromium.launch();
      const context = await browser.newContext({ storageState: state as never, viewport: { width: 1280, height: 800 } }), page = await context.newPage(), view = new T3Page(page, front.url);
      await page.route("**/threads", (route) => { heard.splice(0, heard.length, ...(JSON.parse(route.request().postData() ?? "[]") as ThreadInfo[])); return route.continue(); });
      return { page, t3: view, show: async (branch) => { await page.goto(`${front.url}/${t3.environmentId}/${encodeURIComponent(threads[branch]!)}`); await page.locator("[data-chat-composer-form]").first().waitFor(); } };
    },
    async close() { await browser?.close(); await desk.close(); await front.close(); await t3.close(); fs.rmSync(root, { recursive: true, force: true }); },
  };
}
