/** The Branches plugin against repositories whose truth is known, because they are made here. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { plan, remove } from "../../plugins/branches/delete.js";
import { linesFor } from "../../plugins/branches/judge.js";
import { lookAt, Memory, repositoryOf } from "../../plugins/branches/look.js";
import { repository, shop } from "../../plugins/branches/sample/make.js";
import { agent, commonOf, filesOf, place, see } from "../support/branches.ts";

test("the shop: who collides where, what was forgotten, what a squash brought into main", async () => {
  const { folder, trees } = shop(place()), before = filesOf(path.dirname(folder));
  const { view, row, kinds } = await see(folder, [agent("Dark mode", trees.dark!), agent("Checkout", trees.checkout!, { status: "working" }), agent("Checkout helper", trees.checkout!, { parent: "e:Checkout" })]);
  assert.deepEqual(kinds, { "dark-mode": "collides", checkout: "collides", "old-search": "forgotten", "fix/login-bug": "merged" });
  assert.deepEqual(row("dark-mode").collisions.map(({ title, files }: any) => [title, files]), [["Checkout", ["src/settings.tsx"]]]);
  assert.deepEqual([row("checkout").title, row("checkout").commits, row("checkout").busy], ["Checkout", 4, true]);
  assert.deepEqual([row("old-search").days, row("old-search").files], [9, 3]);
  assert.equal(row("fix/login-bug").title, "Login bug");
  assert.deepEqual([view.count, view.pairs, view.forgotten, view.trunk], [2, 1, 1, "main"]);
  const lines: any = linesFor(view);
  assert.deepEqual(lines["Dark mode"], { line: "Will collide with Checkout: settings.tsx", action: "Show" });
  assert.deepEqual(Object.keys(lines).sort(), ["Checkout", "Checkout helper", "Dark mode"]);
  assert.equal(filesOf(path.dirname(folder)), before);
});

test("every way into main is recognised, and what only looks merged is called unsure", async () => {
  const repo = repository(path.join(place(), "one"));
  repo.commit("start", { "a.txt": "1\n2\n3\n4\n5\n6\n7\n8\n9\n", "b.txt": "b\n" });
  for (const name of ["plain", "fast", "squash", "rebase", "later", "reverted", "open", "fresh", "gathered"]) repo.branch(name);
  repo.on("plain", "p", { "plain.txt": "1\n" });
  repo.on("squash", "s1", { "squash.txt": "1\n" }); repo.on("squash", "s2", { "squash.txt": "1\n2\n" });
  repo.on("rebase", "r1", { "rebase.txt": "1\n" }); repo.on("rebase", "r2", { "rebase2.txt": "1\n" });
  repo.on("later", "l1", { "a.txt": "1\n2\n3\n4\nfive\n6\n7\n8\n9\n" }); repo.on("later", "l2", { "later.txt": "1\n" });
  repo.on("reverted", "v", { "b.txt": "changed\n" });
  repo.on("open", "o", { "open.txt": "1\n" });
  repo.on("gathered", "g", { "gathered.txt": "1\n" });
  repo.branch("next", { from: "gathered" }); repo.on("next", "n", { "next.txt": "1\n" });
  repo.git(["merge", "-q", "--no-ff", "-m", "m", "plain"]);
  repo.git(["branch", "-f", "fast", "main"]); repo.on("fast", "f", { "fast.txt": "1\n" }); repo.git(["merge", "-q", "--ff-only", "fast"]);
  repo.git(["merge", "-q", "--squash", "squash"]); repo.commit("squashed", {});
  repo.git(["cherry-pick", "main..rebase"]);
  repo.git(["merge", "-q", "--squash", "later"]); repo.commit("later squashed", {}); repo.commit("main goes on", { "a.txt": "1\n2\n3\n4\nFIVE!\n6\n7\n8\n9\n" });
  repo.git(["merge", "-q", "--squash", "reverted"]); repo.commit("squashed, then taken back", {}); repo.commit("back", { "b.txt": "b\n" });
  const { kinds, row } = await see(repo.folder);
  assert.deepEqual(kinds, { plain: "merged", fast: "merged", squash: "merged", rebase: "merged", later: "unsure", reverted: "open", open: "open", fresh: "open", gathered: "open", next: "open" });
  assert.equal(row("fresh").empty, true);
  assert.deepEqual(row("gathered").partOf, ["next"]);
  // Only what is surely in main can be deleted.
  assert.deepEqual(["later", "reverted", "open", "fresh"].map((name) => row(name).can), [null, null, null, null]);
});

test("a branch that is gone on the server is unsure, and what was fetched but not pulled is in main", async () => {
  const at = place(), repo = repository(path.join(at, "one"));
  repo.commit("start", { "a.txt": "1\n" });
  repo.git(["init", "-q", "--bare", "-b", "main", path.join(at, "server")]);
  repo.git(["remote", "add", "origin", path.join(at, "server")]);
  for (const name of ["pulled", "gone"]) { repo.branch(name); repo.on(name, name, { [`${name}.txt`]: "1\n" }); }
  repo.git(["push", "-q", "-u", "origin", "main", "pulled", "gone"]);
  repo.git(["switch", "-q", "--detach"]); repo.git(["merge", "-q", "--squash", "pulled"]); repo.commit("on the server", {}); repo.git(["push", "-q", "origin", "HEAD:main"]); repo.git(["switch", "-q", "main"]);
  repo.git(["push", "-q", "origin", "--delete", "gone"]); repo.git(["fetch", "-q", "--prune"]);
  assert.deepEqual((await see(repo.folder)).kinds, { pulled: "merged", gone: "unsure" });
});

test("files that aren't committed collide, too, and new files, and those in main itself", async () => {
  const repo = repository(path.join(place(), "one"));
  repo.commit("start", { "a.txt": "1\n", "b.txt": "1\n" });
  const one = repo.branch("one", { tree: "t-one" })!, two = repo.branch("two", { tree: "t-two" })!, three = repo.branch("three", { tree: "t-three" })!;
  repo.write({ "a.txt": "one\n", "new file.txt": "one\n" }, { at: one });
  repo.commit("two", { "a.txt": "two\n" }, { at: two }); repo.write({ "new file.txt": "two\n" }, { at: two });
  repo.commit("three", { "b.txt": "three\n" }, { at: three });
  repo.write({ "b.txt": "main\n" });
  const { row, facts, view } = await see(repo.folder);
  assert.deepEqual(view.rows.map((one: any) => one.partly), view.rows.map(() => false));
  assert.deepEqual(row("one").collisions[0]!.files.sort(), ["a.txt", "new file.txt"]);
  assert.deepEqual(row("three").collisions[0]!.files, ["b.txt"]);
  assert.equal(row("three").collisions[0]!.title, "Files in main");
  assert.equal(facts.collisions.length, 2);
  assert.equal(view.rows.find((one: any) => one.inTrunk)!.files, 1);
  // The same change on both sides is none.
  repo.write({ "a.txt": "two\n", "new file.txt": "two\n" }, { at: one });
  assert.equal((await see(repo.folder)).facts.collisions.length, 1);
});

test("a rename against a change, a deleted file and a folder in a file's place", async () => {
  const repo = repository(path.join(place(), "one")), long = Array.from({ length: 40 }, (_, at) => `line ${at}`).join("\n");
  repo.commit("start", { "old.txt": long, "gone.txt": "1\n" });
  for (const name of ["rename", "change", "delete", "touch", "folder", "file"]) repo.branch(name);
  repo.on("rename", "r", { "old.txt": null, "new.txt": long }); repo.on("change", "c", { "old.txt": `${long}\nmore` });
  repo.on("delete", "d", { "gone.txt": null }); repo.on("touch", "t", { "gone.txt": "2\n" });
  repo.on("folder", "f", { "place/inner.txt": "1\n" }); repo.on("file", "g", { place: "1\n" });
  const { view } = await see(repo.folder), pairs = view.rows.flatMap((row: any) => row.collisions.map(({ title }: any) => [row.title, title].sort().join("+")));
  // Git carries a change over into the renamed file: no collision there.
  assert.deepEqual([...new Set(pairs)].sort(), ["Delete+Touch", "File+Folder"]);
});

test("names from strangers stay names", async () => {
  const at = place(), repo = repository(path.join(at, "a:b \"quoted\" $(touch pwned)"));
  repo.commit("start", { "a.txt": "1\n" });
  const names = ["$(touch${IFS}pwned)", "`touch-pwned`", "a;touch${IFS}pwned", "ünï/çødé-🚀", "quote\"d'", "<img/src=x/onerror=alert(1)>", "x|y&z"];
  for (const name of names) { repo.branch(name); repo.on(name, "--help; $(touch pwned)", { "a.txt": `${name}\n`, "-f": "x\n" }); }
  repo.git(["update-ref", "refs/heads/-rf", "refs/heads/x|y&z"]); repo.git(["update-ref", "refs/heads/--exec=touch-pwned", "main"]);
  repo.git(["update-ref", "refs/heads/turn\u202ered", "main"]); repo.git(["update-ref", "refs/heads/@", "main"]);
  const { view, row } = await see(repo.folder);
  assert.equal(view.rows.length, names.length + 4);
  for (const name of [...names, "-rf"]) assert.ok(row(name), name);
  // The key is the name itself, and shown nowhere.
  assert.ok(!JSON.stringify(view, (name, value) => (name === "key" || name === "with" ? undefined : value)).includes("\u202e"));
  assert.ok(row("-rf").collisions.length > 0);
  const common = await commonOf(repo.folder);
  await remove(common, await plan(common, "b:--exec=touch-pwned", undefined, []), undefined, []);
  assert.ok(!repo.git(["for-each-ref"]).includes("--exec"));
  assert.deepEqual(fs.readdirSync(at, { recursive: true, encoding: "utf8" }).filter((name) => path.basename(name) === "pwned"), []);
});

test("odd projects: none in git, no commits, another main branch, no branch, a folder that is gone", async () => {
  const plain = place();
  assert.match((await repositoryOf(plain) as { problem: string }).problem, /isn't in git/);
  assert.match((await repositoryOf(path.join(plain, "nowhere")) as { problem: string }).problem, /gone/);
  const empty = repository(path.join(place(), "one"));
  assert.equal((await see(empty.folder)).view.empty, true);

  const repo = repository(path.join(place(), "one"), "develop");
  repo.commit("start", { "a.txt": "1\n" });
  const lost = repo.branch("lost", { tree: "t-lost" })!, loose = repo.branch("loose", { tree: "t-loose" })!;
  repo.commit("work", { "lost.txt": "1\n" }, { at: lost }); fs.rmSync(lost, { recursive: true });
  repo.git(["switch", "-q", "--detach"], { at: loose }); repo.commit("on no branch", { "loose.txt": "1\n" }, { at: loose });
  const { view, row } = await see(repo.folder, [agent("Lost one", lost, { branch: "lost" })]);
  assert.equal(view.trunk, "develop");
  assert.deepEqual([row("lost").gone, row("lost").title, row("lost").commits], [true, "Lost one", 1]);
  const none = view.rows.find((one: any) => one.branch === null)!;
  assert.deepEqual([none.commits, none.title], [1, "No branch: t-loose"]);
  // The reader's own choice wins.
  assert.equal((await see(repo.folder, [], "lost")).view.trunk, "lost");
});

test("old branches without a folder or an open thread are no work somebody forgot", async () => {
  const repo = repository(path.join(place(), "one"));
  repo.commit("start", { "a.txt": "1\n" }, { ago: 90 });
  for (const name of ["old", "older"]) { repo.branch(name, { ago: 60 }); repo.on(name, name, { "a.txt": `${name}\n` }, { ago: 60 }); }
  const { kinds, view } = await see(repo.folder);
  assert.deepEqual([kinds, view.count], [{ old: "old", older: "old" }, 0]);
  const thread = agent("Still open", null, { branch: "old", activeAt: new Date(Date.now() - 20 * 86_400_000).toISOString() });
  assert.deepEqual((await see(repo.folder, [thread])).kinds, { old: "forgotten", older: "old" });
});

test("a second look asks git only for what is new", async () => {
  const { folder, trees, repo } = shop(place()), memory = new Memory(), log = path.join(place(), "trace");
  const calls = async () => { fs.rmSync(log, { force: true }); process.env.GIT_TRACE2_EVENT = log; try { await see(folder, [], undefined, memory); } finally { delete process.env.GIT_TRACE2_EVENT; } return fs.readFileSync(log, "utf8").split("\n").filter((line) => line.includes('"event":"start"')).map((line) => (JSON.parse(line) as { argv: string[] }).argv.join(" ")); };
  assert.ok((await calls()).some((line) => line.includes("merge-tree")));
  const second = await calls();
  for (const word of ["merge-tree", "merge-base", "rev-list", "reflog", "patch-id", "--name-only"]) assert.ok(!second.some((line) => line.includes(word)), word);
  repo.commit("one more", { "src/theme.ts": "export const dark = 1;\n" }, { at: trees.dark! });
  assert.equal((await calls()).filter((line) => line.includes("merge-tree")).length, 2);
});

test("when one agent wrote something, only its folder is asked for changed files", async () => {
  const { folder, trees, repo } = shop(place()), common = await commonOf(folder), memory = new Memory();
  await lookAt(common, memory, undefined);
  for (const at of [trees.dark!, trees.checkout!]) repo.write({ "new.txt": `${at}\n` }, { at });
  const files = async (only: Set<string> | null) => Object.fromEntries((await lookAt(common, memory, undefined, { only })).works.map((work: any) => [work.branch, work.files.length]));
  assert.deepEqual(await files(new Set([trees.dark!])), { "dark-mode": 1, checkout: 0, "old-search": 3, "fix/login-bug": 0 });
  assert.equal((await files(null)).checkout, 1);
  memory.close();
});

test("one disagreement is told once, with the branch it comes from", async () => {
  const repo = repository(path.join(place(), "one"));
  repo.commit("start", { "a.txt": "1\n", "b.txt": "1\n" });
  repo.branch("next"); repo.on("next", "n", { "a.txt": "next\n" });
  for (const name of ["one", "two"]) { repo.branch(name, { from: "next" }); repo.on(name, name, { [`${name}.txt`]: "1\n" }); }
  repo.branch("mine"); repo.on("mine", "m", { "a.txt": "mine\n" });
  repo.on("two", "own", { "b.txt": "two\n" });
  const pairs = async (wanted?: string) => { const { view } = await see(repo.folder, [], wanted); return [view.pairs, view.rows.flatMap((row: any) => [...row.collisions.map(({ title }: any) => title), ...(row.kind === "collides" && row.withTrunk.length > 0 ? ["trunk"] : [])].map((title) => `${row.title}+${title}`)).sort()]; };
  assert.deepEqual(await pairs(), [1, ["Mine+Next", "Next+Mine"]]);
  assert.deepEqual(await pairs("next"), [1, ["Mine+trunk"]]);
  // Something of its own is another disagreement.
  repo.on("mine", "more", { "b.txt": "mine\n" });
  assert.deepEqual(await pairs(), [2, ["Mine+Next", "Mine+Two", "Next+Mine", "Two+Mine"]]);
  // Brought together in a third branch, the two are done with each other.
  repo.branch("both", { from: "two" }); repo.git(["switch", "-q", "both"]); repo.git(["merge", "-q", "-X", "ours", "-m", "both", "mine"]); repo.git(["switch", "-q", "main"]);
  assert.deepEqual(await pairs(), [0, []]);
});

test("what git can't compare is said, not taken for good", async () => {
  const repo = repository(path.join(place(), "one"));
  repo.commit("start", { "a.txt": "1\n" });
  for (const name of ["one", "two"]) { repo.branch(name); repo.on(name, name, { "a.txt": `${name}\n` }); }
  repo.git(["switch", "-q", "--orphan", "alone"]); repo.commit("another start", { "a.txt": "alone\n" }); repo.git(["switch", "-q", "main"]);
  const { view, row } = await see(repo.folder);
  assert.deepEqual([view.pairs, row("alone").kind, row("alone").can, row("alone").alone, row("one").alone], [1, "open", null, true, false]);
  // An older git doesn't know how to try a merge on paper.
  const old = place(), before = process.env.PATH;
  fs.writeFileSync(path.join(old, "git"), `#!/bin/sh\nfor word; do [ "$word" = --version ] && echo "git version 2.39.5" && exit; done\nPATH="${before}" exec git "$@"\n`, { mode: 0o755 });
  process.env.PATH = `${old}:${before}`;
  try { await assert.rejects(see(repo.folder), /Git 2\.40 or newer is needed to compare branches, this is 2\.39\.5/); } finally { process.env.PATH = before; }
});
