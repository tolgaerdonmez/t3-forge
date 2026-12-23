// The only file that changes anything: it takes away a branch that is in main, and its worktree. Everything is asked again
// right before, since agents go on while a window is open, and git itself is never told to use force.
import fs from "node:fs";
import { BUSY, clean, short, threadsOf } from "./judge.js";
import { blockedBy, lookAt, Memory, uncommitted, worktrees } from "./look.js";
import { change, look } from "./git.js";

/** What would go, in full, or an error that says why nothing may. */
export async function plan(common, key, wanted, threads) {
  if (threads === null) throw new Error("T3 Code hasn't said yet which agents are running. Try again in a moment");
  // Nothing remembered: all of it is asked again.
  const memory = new Memory(), facts = await lookAt(common, memory, wanted).finally(() => memory.close()), work = facts.works.find((one) => one.key === key);
  if (!work) throw new Error("It is gone already");
  const trees = await worktrees(common), { tree } = work;
  if (work.branch !== null && work.branch === facts.trunk) throw new Error(`${facts.trunk} itself stays`);
  if (work.merged !== "yes") throw new Error(`Not everything in it is in ${facts.trunk}`);
  if (threadsOf(work, threads, trees).some(({ status }) => BUSY.includes(status))) throw new Error("An agent is working there");
  if (tree?.main) throw new Error("It is open in the project's own folder. That folder stays");
  if (trees.filter(({ branch }) => branch !== null && branch === work.branch).length > 1) throw new Error("It is open in two folders");
  let ignored = [];
  if (tree) {
    if (tree.locked) throw new Error("Its folder is locked in git");
    if (!tree.gone) {
      const now = await uncommitted(tree.folder, ["--ignored=traditional"]);
      if (now.files.length > 0) throw new Error("It has files that were never committed");
      if (blockedBy((await look(tree.folder, ["rev-parse", "--path-format=absolute", "--git-dir"])).trim())) throw new Error("A merge or rebase is unfinished there");
      ({ ignored } = now);
      // A worktree inside this one would go along.
      if (trees.some((other) => other.folder !== tree.folder && other.folder.startsWith(`${tree.folder}/`))) throw new Error("Another worktree lies inside its folder");
    }
  }
  return { key, branch: work.branch, shown: clean(work.branch, 250), tip: work.tip, folder: tree ? tree.listed : null, at: tree ? short(tree.listed) : null, gone: tree?.gone ?? false, ignored, trunk: facts.trunk };
}

/** `agreed`: what the reader saw and said yes to. */
export async function remove(common, agreed, wanted, threads) {
  const now = await plan(common, agreed.key, wanted, threads);
  if (now.tip !== agreed.tip || now.folder !== agreed.folder || now.branch !== agreed.branch) throw new Error("It changed since you looked. Look again");
  if (now.ignored.some((name) => !agreed.ignored.includes(name))) throw new Error("New files appeared in its folder since you looked. Look again");
  if (now.folder) {
    await change(common, ["worktree", "remove", "--", now.folder]);
    if (fs.existsSync(now.folder) && !now.gone) throw new Error("Git took the worktree away, but some of its folder is still there");
  }
  // Only if it still ends at the commit that was checked.
  if (now.branch !== null) {
    await change(common, ["update-ref", "-d", `refs/heads/${now.branch}`, now.tip]);
    await change(common, ["config", "--remove-section", `branch.${now.branch}`]).catch(() => {});
  }
  return { branch: now.branch, tip: now.tip };
}
