/** Brings the newest release of this project: its code, then the page and the hub made with it. If one of them doesn't work, everything is as before. */
import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { NAME } from "../../shared/brand.ts";
import { alone } from "../alone.ts";
import { pageInfo } from "../install-page.ts";
import { look, ownVersion, writeNews } from "../news.ts";
import { answer, Failed, ROOT, run, step, tell } from "../run.ts";
import { runningT3 } from "../t3.ts";

const git = (...args: string[]) => run("git", ["-C", ROOT, ...args], { env: { GIT_TERMINAL_PROMPT: "0" } });
/** A command of the version that lies there now. This process still is the old one. */
const now = (...args: string[]) => run(process.execPath, [path.join(ROOT, "cli/main.ts"), ...args]);

export default async function upgrade() {
  const home = new Home(), old = ownVersion(), { isSure, news: found } = await look(home, true);
  if (!isSure && !found) throw new Failed(`The address of ${NAME} couldn't be asked for a newer version`, `Is there a network, and an address in ${ROOT}? git remote get-url origin`);
  if (!found) { tell(`${NAME} ${old} is the newest`); return answer({ ok: true, version: old, changed: false }); }
  if ((await git("status", "--porcelain", "--untracked-files=no")).output.trim() !== "") throw new Failed(`Files of this project were changed here, in ${ROOT}`, "Ask the user whether those changes may go. If so: git checkout -- . and repeat this");
  const before = (await git("rev-parse", "HEAD")).output.trim();
  await alone(home.make(), "upgrade", async () => {
    await git("merge", "--quiet", "--ff-only", `v${found.version}`).catch(() => { throw new Failed(`This copy has changes of its own, so ${found.version} can't simply follow`, `Clone the project anew next to ${ROOT}, or merge v${found.version} by hand`); });
    const page = pageInfo(home), hadFailed = fs.existsSync(home.updateFailed), t3 = (await runningT3(home))?.version ?? page?.tag;
    try {
      if (page && t3) await step(`page for T3 Code ${t3} with ${NAME} ${found.version}`, () => now("update", "--again", "--t3", t3));
      await step("hub", () => now("service", "renew"));
    } catch (error) {
      await git("reset", "--quiet", "--hard", before);
      // Whatever fails on the way back, the rest of it goes on.
      const isPageBack = !page || pageInfo(home)?.builtAt === page.builtAt || (await step(`page for T3 Code ${page.tag} as before`, () => now("update", "--again", "--t3", page.tag)).then(() => true, () => false));
      await now("service", "renew").catch(() => {});
      // What it says is about the version that is gone again.
      if (!hadFailed) fs.rmSync(home.updateFailed, { force: true });
      writeNews(home, { lookedAt: new Date().toISOString(), forge: { ...found, failed: true } });
      throw new Failed(`${NAME} ${found.version} doesn't work here, so ${old} is back.\n${error instanceof Error ? error.message : String(error)}`, `${isPageBack ? "Everything is as before." : "Only the page couldn't be built as before: node cli/main.ts update --again."} Look whether the project has an issue about it, and tell the user`);
    }
  });
  tell(`${NAME} ${found.version}, made for T3 Code ${found.t3}\n\n${found.changes}`);
  answer({ ok: true, version: found.version, changed: true, changes: found.changes, next: { who: "agent", what: "Look whether everything runs", command: "node cli/main.ts status --json" } });
}
