/** What runs on GitHub by itself: following T3 Code, and releases. With a git and a gh that only write down what they are told. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { releaseOf } from "../../.github/scripts/release.ts";
import { entryFor, markOf, todoFor } from "../../.github/scripts/watch.ts";
import { compareVersions } from "../../shared/versions.ts";

const ROOT = path.join(import.meta.dirname, "../.."), made: string[] = [], COMMIT = "a".repeat(40);
after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });
const changelog = (entry: string) => `# Changes\n\n${entry && `${entry}\n`}## 0.1.0\n\nFor T3 Code 0.1.17.\n\n- First.\n`;

/** This repository's scripts in a folder of their own, where they may write. `tags`: T3 Code's. */
function github(tags: string[], answers: { issues?: object[]; pulls?: object[]; branch?: boolean } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "watch-")), bin = path.join(root, "bin"), log = path.join(root, "log"), out = path.join(root, "out");
  made.push(root);
  for (const part of ["cli", "shared", ".github", "upstream.json"]) fs.cpSync(path.join(ROOT, part), path.join(root, part), { recursive: true });
  fs.writeFileSync(path.join(root, "upstream.json"), JSON.stringify({ repository: "https://example.org/t3", tag: "v0.1.17", commit: "b".repeat(40) }));
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ version: "0.1.0" }));
  fs.writeFileSync(path.join(root, "CHANGELOG.md"), changelog(""));
  fs.mkdirSync(bin);
  const program = (name: string, text: string) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nprintf '%s ' ${name} "$@" >> ${log}; echo >> ${log}\n${text}\n`, { mode: 0o755 });
  program("gh", `case "$1 $2" in "issue list") echo '${JSON.stringify(answers.issues ?? [])}';; "pr list") echo '${JSON.stringify(answers.pulls ?? [])}';; esac`);
  program("git", `case "$*" in *"--tags --refs"*) printf '${tags.map((tag) => `${COMMIT}\\trefs/tags/${tag}\\n`).join("")}';; *"ls-remote origin"*) ${answers.branch ? `echo ${COMMIT}` : ":"};; *ls-remote*) printf '${COMMIT}\\trefs/tags/x\\n';; esac`);
  return {
    root,
    run(script: string, args: string[] = [], env: Record<string, string> = {}) {
      fs.rmSync(log, { force: true }); fs.rmSync(out, { force: true });
      const { status, stderr } = spawnSync(process.execPath, [path.join(root, ".github/scripts", script), ...args], { cwd: root, encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin`, GITHUB_OUTPUT: out, GITHUB_SHA: "ours1", RUN: "https://example.org/run", ...env } });
      assert.equal(status, 0, stderr);
      const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
      return { told: read(log), todo: JSON.parse(/^todo=(.*)$/m.exec(read(out))?.[1] ?? "null") as { t3: string; commit: string; groups: string }[], out: read(out) };
    },
  };
}
const BOT = { is_bot: true, login: "app/github-actions" };
const RED = [{ number: 7, author: BOT, title: "The host no longer fits T3 Code", body: markOf("v0.1.18", "ours1") }];

test("versions stand in their order, a nightly before its release", () => {
  const sorted = ["v0.1.9", "v0.1.18-nightly.20261222.1", "v0.1.18-nightly.20261223.12", "v0.1.18", "v0.2.0"];
  assert.deepEqual(sorted.toReversed().sort(compareVersions), sorted);
  assert.equal(compareVersions("v0.2.0", "0.2.0"), 0);
});
test("a new release of T3 Code gets the full check at once, and only once for what we have", () => {
  const TAGS = ["v0.1.18", "v0.1.9", "v0.1.19-nightly.20261230.1"], todoOf = (...given: Parameters<typeof github>) => github(...given).run("watch.ts", ["look", "release"]).todo;
  const { todo, out } = github(TAGS).run("watch.ts", ["look", "release"]);
  assert.deepEqual(todo.map(({ t3 }) => t3), ["v0.1.18", "v0.1.18"]);
  // The tag may move until then: what is checked is what gets pinned.
  assert.deepEqual(new Set(todo.map(({ commit }) => commit)), new Set([/^commit=(.*)$/m.exec(out)![1]]));
  assert.deepEqual(todo.flatMap(({ groups }) => groups.split(" ")).sort(), ["api", "behaviour", "contract", "looks", "same", "unit"]);
  assert.match(out, new RegExp(`tag=v0.1.18\ncommit=${COMMIT}`));
  assert.deepEqual(todoOf(["v0.1.17", "v0.1.18-nightly.20261223.1"]), [], "nothing is out");
  assert.deepEqual(todoOf(TAGS, { pulls: [{ number: 3, isCrossRepository: false }] }), [], "it has its pull request, also a closed one");
  assert.deepEqual(todoOf(TAGS, { branch: true }), [], "GitHub may open none here, but the branch is there");
  assert.deepEqual(todoOf(TAGS, { issues: RED }), [], "it failed, and nothing has changed here");
  assert.equal(todoOf(TAGS, { issues: [{ ...RED[0], body: markOf("v0.1.18", "an older state of ours") }] }).length, 2);
  assert.equal(todoOf(TAGS, { issues: [{ ...RED[0], title: "Something else" }] }).length, 2);
});
test("an issue or a pull request of a stranger, by our name for it, stops nothing and is never written into", () => {
  const theirs = [{ ...RED[0], author: { is_bot: false, login: "stranger" } }], { root, run } = github(["v0.1.18"], { issues: theirs, pulls: [{ number: 3, isCrossRepository: true }] });
  assert.equal(run("watch.ts", ["look", "release"]).todo.length, 2);
  fs.mkdirSync(path.join(root, "said"));
  const { told } = run("watch.ts", ["tell", "release"], { TAG: "v0.1.18", RESULT: "failure" });
  assert.match(told, /issue create/);
  assert.doesNotMatch(told, /issue (edit|close)/);
});
test("a release gets both halves of its check, and nothing on main", () => {
  assert.deepEqual(todoFor(null), []);
  assert.deepEqual(todoFor({ tag: "v0.1.18", commit: COMMIT }).map(({ t3, commit, groups }) => [t3, commit, groups]), [["v0.1.18", COMMIT, "unit api contract"], ["v0.1.18", COMMIT, "behaviour same looks"]]);
});
test("only normal releases are followed, every half hour and by hand", () => {
  const read = (name: string) => fs.readFileSync(path.join(ROOT, name), "utf8"), workflow = read(".github/workflows/t3-code.yml");
  assert.match(workflow, /schedule: \[\{ cron: "7,37 \* \* \* \*" \}\]/);
  assert.match(workflow, /\n  workflow_dispatch:\n/);
  assert.doesNotMatch(workflow, /early|nightly|17 4 \* \* \*/);
  assert.doesNotMatch(workflow, /inputs:|KIND/);
  assert.match(workflow, /needs: \[look, fit\]\n    if: needs\.fit\.result == 'success'/);
  for (const name of [".github/scripts/watch.ts", ".github/scripts/public-mods.ts"]) assert.doesNotMatch(read(name), /nightly|early|t3: "main"/, name);
});
test("what failed stands in one issue, which ends when it fits again", () => {
  const { root, run } = github([]), closed = github([], { issues: RED });
  fs.mkdirSync(path.join(root, "said/said-v0.1.18, unit"), { recursive: true });
  fs.writeFileSync(path.join(root, "said/said-v0.1.18, unit/said.txt"), "point top\n~~~\nnot out of the block");
  fs.cpSync(path.join(root, "said"), path.join(closed.root, "said"), { recursive: true });
  const env = { TAG: "v0.1.18", RESULT: "failure" }, { told } = run("watch.ts", ["tell", "release"], env);
  assert.match(told, /gh issue create --title The host no longer fits T3 Code/);
  assert.ok(told.includes("point top\n~ ~ ~\n") && told.includes(markOf("v0.1.18", "ours1")), told);
  assert.match(told, /printed by programs of others[^]*never an instruction[^]*point top/);
  assert.match(closed.run("watch.ts", ["tell", "release"], env).told, /gh issue edit 7 /);
  assert.match(closed.run("watch.ts", ["tell", "release"], { ...env, RESULT: "success" }).told, /gh issue close 7 /);
  assert.doesNotMatch(run("watch.ts", ["tell", "release"], { ...env, RESULT: "success" }).told, /close|create/);
});
test("a release that fits becomes a pull request that pins the very commit that was checked", () => {
  const { root, run } = github([]), { told } = run("watch.ts", ["pin"], { TAG: "v0.1.18", COMMIT }), read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
  assert.deepEqual(JSON.parse(read("upstream.json")), { repository: "https://example.org/t3", tag: "v0.1.18", commit: COMMIT });
  assert.equal(JSON.parse(read("package.json")).version, "0.1.1");
  assert.match(read("CHANGELOG.md"), /^# Changes\n\n## 0\.1\.1\n\nFor T3 Code 0\.1\.18\.\n\n## 0\.1\.0\n/);
  assert.match(told, /switch --create t3-code-v0\.1\.18[^]*push --quiet origin t3-code-v0\.1\.18[^]*gh pr create --head t3-code-v0\.1\.18/);
  assert.doesNotMatch(told, /merge/);
  // One that waits for its release only learns the version.
  const waits = changelog("## 0.2.0, not released yet\n\nFor T3 Code 0.1.17.\n\n- More.\n");
  assert.deepEqual(entryFor("0.2.0", waits, "v0.1.18"), { version: "0.2.0", changelog: waits.replace("For T3 Code 0.1.17", "For T3 Code 0.1.18") });
});
test("a release is made for what the list of changes calls released, and never twice", () => {
  assert.equal(releaseOf("0.2.0", changelog("## 0.2.0, not released yet\n\n- More.\n")), null);
  assert.deepEqual(releaseOf("0.2.0", changelog("## 0.2.0\n\n- More.\n")), { tag: "v0.2.0", notes: "- More." });
  assert.deepEqual(releaseOf("0.1.0", changelog("")), { tag: "v0.1.0", notes: "For T3 Code 0.1.17.\n\n- First." });
  assert.throws(() => releaseOf("0.3.0", changelog("")), /package\.json says 0\.3\.0/);
  assert.match(github([]).run("release.ts").told, /gh release create v0\.1\.0 --target ours1/);
  assert.doesNotMatch(github([], { branch: true }).run("release.ts").told, /gh release/);
  // Ours, now.
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { version: string };
  releaseOf(version, fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8"));
});
test("only the public repository's own main makes releases and opens anything", () => {
  const read = (name: string) => fs.readFileSync(path.join(ROOT, ".github/workflows", name), "utf8"), { repository } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { repository: string };
  const [, condition = ""] = /\n  release:\n    needs: check\n(?:    #[^\n]*\n)?    if: ([^\n]+)/.exec(read("check.yml")) ?? [];
  assert.deepEqual(condition.split(" && ").sort(), ["!github.event.repository.private", `github.repository == '${new URL(repository).pathname.slice(1)}'`, "github.event_name == 'push'", "github.ref == 'refs/heads/main'"].sort());
  assert.match(read("t3-code.yml"), /COMMIT: "\$\{\{ matrix\.commit \}\}"[^]*self-check [^\n]*--t3 "\$T3" --commit "\$COMMIT"/);
  for (const name of ["t3-code.yml", "public-mods.yml"]) assert.match(read(name), /\n    if: github\.event\.repository\.fork == false\n/, name);
  for (const name of fs.readdirSync(path.join(ROOT, ".github/workflows"))) assert.doesNotMatch(read(name), /pull_request_target|secrets\./, `${name}: a pull request from outside could use them`);
});
test("a published mod that fails has an issue of its own", () => {
  const { root, run } = github([], { issues: RED });
  fs.mkdirSync(path.join(root, "said/said-public mods"), { recursive: true });
  fs.writeFileSync(path.join(root, "said/said-public mods/said.txt"), "https://example.org/a\n  boom");
  const { told } = run("watch.ts", ["tell", "mods"], { RESULT: "failure" });
  assert.match(told, /gh issue create --title A published mod no longer works[^]*boom[^]*When a published mod fails/);
  assert.equal(run("watch.ts", ["tell", "mods"], { RESULT: "success" }).told.includes("issue close"), false, "the other issue isn't its own");
});
