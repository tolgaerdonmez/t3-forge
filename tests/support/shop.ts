/**
 * The Branches plugin with T3 Code's own server: an invented project, whose agents got their worktrees from T3 Code itself.
 * Only one thing is staged: the last sign of life of "Old search" is nine days ago.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import { pageFor } from "../../cli/pages.ts";
import { CACHE } from "../../cli/run.ts";
import type { ThreadInfo } from "../../shared/protocol.ts";
import { checkoutOf, pinned } from "../../cli/upstream.ts";
import { fill, start, WORK } from "../../plugins/branches/sample/make.js";
import { Desk, T3Page } from "./desk.ts";
import { startFront } from "./front.ts";
import { SIGNED_IN, signIn } from "./setup.ts";
import { startT3, t3Command } from "./t3.ts";

const TITLES: Record<string, string> = { "fix/login-bug": "Login bug", "dark-mode": "Dark mode", checkout: "Checkout", "old-search": "Old search" };
const until = async <T>(what: string, find: () => Promise<T | null | undefined | false>): Promise<T> => { for (const end = Date.now() + 40_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200))) { const found = await find().catch(() => null); if (found) return found; } throw new Error(`${what} never came`); };

export interface Shop { readonly folder: string; readonly trees: Record<string, string>; readonly repo: ReturnType<typeof start>; readonly threads: Record<string, string>; readonly heard: ThreadInfo[]; readonly desk: Desk; open(options?: { width?: number; height?: number; dark?: boolean; phone?: boolean; video?: string }): Promise<{ page: Page; t3: T3Page; show(branch: string): Promise<void> }>; ask(...args: string[]): Promise<string>; close(): Promise<void> }

const ASKED: Record<string, string> = { "fix/login-bug": "Names with a space at the end can't log in", "dark-mode": "Add a dark theme that follows the system", checkout: "Let people pay by card", "old-search": "Try a better search" };
/** `answer`: what the agents say, for pictures. */
export async function openShop({ answer }: { answer?: string } = {}): Promise<Shop> {
  // In a run of the checks, the version under check: building another one here would push its page out of the cache.
  const { CHECK_T3, CHECK_OURS, CHECK_PLAIN } = process.env, { commit } = pinned();
  const checkout = CHECK_T3 ?? checkoutOf(commit), ours = CHECK_OURS ?? (await pageFor(commit)), plain = CHECK_PLAIN ?? (await pageFor(commit, { plain: true }));
  const t3 = await startT3(checkout, (fresh, home) => signIn(checkout, plain, fresh, home), { first: ["Ideas for spring", "showcase"] });
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "shop-"))), repo = start(root), desk = new Desk(), ask = (...args: string[]) => t3Command(checkout, t3.home, args);
  if (answer) {
    // The next run of the checks puts its own back.
    const file = path.join(CACHE, "test/stage/agent/scripts/dev-replay/showcase_transcript.ndjson"), lines = fs.readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const line of lines) if (line.frame?.params?.update?.content?.text) line.frame.params.update.content.text = answer;
    fs.writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
  }
  await ask("project", "remove", path.join(CACHE, "test/stage/project"), "--force");
  await ask("project", "add", repo.folder);
  const threads: Record<string, string> = {}, trees: Record<string, string> = {};
  for (const [branch, [name]] of Object.entries(WORK)) {
    const { threadId } = JSON.parse(await ask("thread", "start", repo.folder, ASKED[branch]!, "--title", TITLES[branch]!, "--provider", "replay", "--model", "showcase", "--worktree", "main", "--branch", branch, "--json")) as { threadId: string };
    threads[branch] = threadId;
    trees[name as string] = await until(`the worktree of ${branch}`, async () => repo.git(["worktree", "list", "--porcelain"]).split("\n\n").find((block: string) => block.includes(`branch refs/heads/${branch}`))?.split("\n")[0]?.slice("worktree ".length));
  }
  await until("the agents' answers", async () => (JSON.parse(await ask("thread", "list", "--project", repo.folder, "--json")) as { status: string }[]).every(({ status }) => status === "completed"));
  fill(repo, trees);
  const front = await startFront(ours, t3.port);
  desk.add("branches"); fs.rmSync(path.join(desk.home, "data/branches"), { recursive: true, force: true });
  await desk.startHub(front.origins);
  front.connect({ hub: desk.hubUrl, key: desk.key });
  const { auth } = (await (await fetch(`http://127.0.0.1:${t3.port}/api/auth/session`)).json()) as { auth: { sessionCookieName: string } };
  const kept = JSON.parse(fs.readFileSync(path.join(t3.home, SIGNED_IN), "utf8")) as { cookies: { name: string }[] }, state = { ...kept, cookies: kept.cookies.map((cookie) => ({ ...cookie, name: auth.sessionCookieName })) };
  let browser: Browser | null = null;
  /** What T3 Code's page told the hub last, before anything here changed it. */
  const heard: ThreadInfo[] = [], device = ((await (await fetch(`http://127.0.0.1:${t3.port}/.well-known/t3/environment`)).json()) as { label: string }).label;
  return {
    folder: repo.folder, trees, repo, threads, heard, desk, ask,
    async open({ width = 1280, height = 800, dark = true, phone = false, video } = {}) {
      browser ??= await chromium.launch();
      const context = await browser.newContext({ storageState: state as never, viewport: { width, height }, colorScheme: dark ? "dark" : "light", isMobile: phone, hasTouch: phone, ...(video ? { recordVideo: { dir: video, size: { width, height } } } : {}) }), page = await context.newPage(), view = new T3Page(page, front.url);
      await page.route("**/threads", async (route) => {
        const told = JSON.parse(route.request().postData() ?? "[]") as ThreadInfo[];
        heard.splice(0, heard.length, ...told);
        await route.continue({ postData: JSON.stringify(told.map((one) => ({ ...one, ...(one.threadId === threads["old-search"] ? { activeAt: new Date(Date.now() - 9.2 * 86_400_000).toISOString(), askedAt: null } : {}) }))) });
      });
      // The computer's own name, and where this repository lies, are nobody's business.
      await page.addInitScript((names) => { const hide = () => { const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT); for (let at; (at = walk.nextNode()); ) for (const [name, other] of names) if (at.nodeValue!.includes(name)) at.nodeValue = at.nodeValue!.replaceAll(name, other); }; new MutationObserver(hide).observe(document, { subtree: true, childList: true, characterData: true }); }, [[device, "Laptop"], [path.join(t3.home, "t3").replace(os.homedir(), "~"), "~/.t3"], [root, "~/code"]] as const);
      return { page, t3: view, show: async (branch) => { await page.goto(`${front.url}/${t3.environmentId}/${encodeURIComponent(threads[branch]!)}`); await page.locator("[data-chat-composer-form]").first().waitFor(); } };
    },
    async close() { await browser?.close(); await desk.close(); await front.close(); await t3.close(); fs.rmSync(root, { recursive: true, force: true }); },
  };
}
