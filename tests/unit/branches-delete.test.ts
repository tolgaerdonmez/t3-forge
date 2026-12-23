/** The one thing the Branches plugin changes: it takes away what is surely done, and nothing else. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { plan, remove } from "../../plugins/branches/delete.js";
import { shop } from "../../plugins/branches/sample/make.js";
import { agent, commonOf, place } from "../support/branches.ts";

test("deleting takes a merged branch and its folder, names what else goes, and can be undone", async () => {
  const { folder, trees, repo } = shop(place()), common = await commonOf(folder), key = "b:fix/login-bug", asked: any = await plan(common, key, undefined, []);
  assert.deepEqual([asked.branch, asked.folder, asked.ignored], ["fix/login-bug", trees.login, ["notes.local"]]);
  assert.ok(fs.existsSync(trees.login!));
  // An agent went on while the question was on screen.
  await assert.rejects(remove(common, { ...asked, tip: "0".repeat(40) }, undefined, []), /changed since/);
  await assert.rejects(remove(common, { ...asked, ignored: [] }, undefined, []), /New files/);
  assert.ok(fs.existsSync(trees.login!));
  const gone: any = await remove(common, asked, undefined, []);
  assert.equal(fs.existsSync(trees.login!), false);
  assert.ok(!repo.git(["branch", "--list"]).includes("login"));
  repo.git(["branch", gone.branch, gone.tip]);
  assert.equal(repo.git(["log", "-1", "--format=%s", "fix/login-bug"]), "Test it");
});

test("deleting refuses whatever isn't surely done", async () => {
  const { folder, trees, repo } = shop(place()), common = await commonOf(folder), key = "b:fix/login-bug", no = (threads: object[] | null, why: RegExp, one = key) => assert.rejects(plan(common, one, undefined, threads as any), why);
  await no(null, /hasn't said/);
  for (const status of ["working", "waiting-for-you"]) await no([agent("Login", trees.login!, { status })], /agent is working/);
  await no([agent("Login", path.join(trees.login!, "src"), { status: "working" })], /agent is working/);
  for (const other of ["dark-mode", "checkout", "old-search"]) await no([], /Not everything/, `b:${other}`);
  await no([], /gone already/, "b:main");
  repo.write({ "note.txt": "mine\n" }, { at: trees.login! });
  await no([], /never committed/);
  fs.rmSync(path.join(trees.login!, "note.txt"));
  repo.git(["worktree", "lock", trees.login!]); await no([], /locked/); repo.git(["worktree", "unlock", trees.login!]);
  // In the project's own folder.
  repo.git(["branch", "done"]); repo.git(["switch", "-q", "done"]); repo.commit("x", {}); repo.git(["switch", "-q", "main"]); repo.git(["merge", "-q", "done"]); repo.git(["switch", "-q", "done"]);
  await no([], /project's own folder/, "b:done");
  assert.ok(fs.existsSync(trees.login!));
  assert.equal(repo.git(["for-each-ref", "--format=x", "refs/heads"]).split("\n").length, 6);
});
