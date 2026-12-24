/** Mods with full access, as far as it goes without T3 Code: what they may say, what the page gets for them, and what follows when it can't. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { Drift } from "../../cli/build.ts";
import { pageWith } from "../../cli/full.ts";
import { type State, nextFor } from "../../cli/state.ts";
import { ask } from "../../hub/asks.ts";
import { Home } from "../../hub/home.ts";
import { startHub } from "../../hub/hub.ts";
import { NOTHING, sortExtras, t3Modules } from "../../seams/t3-modules.ts";
import { parseManifest, wantsPage } from "../../shared/manifest.ts";
import type { ModInfo } from "../../shared/protocol.ts";

const made: string[] = [];
const temp = () => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), "full-")); made.push(folder); return folder; };
after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });
const put = (folder: string, files: Record<string, string>) => { for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); } };
const full = { api: 1, title: "Board", icon: "1", version: "1", access: "full", main: "main.tsx" };

test("full access is said in one word, and only such a mod may draw with its script or go around a function", () => {
  const problems = (raw: object) => { const parsed = parseManifest(raw); return "problems" in parsed ? parsed.problems.join("\n") : ""; };
  assert.equal(problems(full), "");
  assert.equal(problems({ ...full, places: { page: "main", panel: "index.html" }, wraps: ["~/hooks/useTheme#useTheme"] }), "");
  const { access: _access, main: _main, ...plain } = { ...full, places: { page: "index.html" } };
  assert.match(problems({ ...plain, places: { page: "main" } }), /"places.page" must be a .html file/);
  assert.match(problems({ ...plain, main: "main.tsx" }), /belong together/);
  assert.match(problems({ ...plain, access: "full" }), /belong together/);
  assert.match(problems({ ...plain, wraps: ["~/a#b"] }), /in a mod with "access": "full"/);
  assert.match(problems({ ...full, access: "some" }), /can only be "full"/);
  assert.match(problems({ ...full, main: "../main.tsx" }), /inside the mod's folder/);
  for (const wrap of ["~/hooks/useTheme", "~/a#b\nimport", "react#useState", "~/a#b c"]) assert.match(problems({ ...full, wraps: [wrap] }), /"wraps" must be/, wrap);
});
test("the question names it first, and it is never the highlighted answer", () => {
  const home = new Home(temp()).make(), from = temp();
  put(from, { "mod.json": JSON.stringify({ ...full, uses: ["threads"] }), "main.tsx": "" });
  const asked = ask(home, "board", from, "https://a.example.org/x");
  assert.match(asked.rights[0]!, /can do everything that you can do in T3 Code, and with it on this computer/);
  assert.match(asked.warning, /Install it only if you trust who wrote it/);
  assert.equal(asked.isRisky, true);
});

/** Two parts of T3 Code that load at its start, one that loads later. */
const t3 = () => {
  const root = temp();
  put(path.join(root, "apps/web/src"), {
    "main.tsx": 'import { App } from "./AppRoot";\nimport type { Never } from "./never";\nimport "./index.css";\n', "AppRoot.tsx": 'import { useTheme } from "~/hooks/useTheme";\nimport { useState } from "react";\nconst Later = import("./Later");\nexport const App = 1;\n',
    "hooks/useTheme.ts": "export function useTheme() {}\n", "Later.tsx": "export const Later = () => null;\nconst inner = 1;\n", "never.ts": "export type Never = 1;\n", "state/usage.ts": "export const usage = 1;\n", "state/usage.logic.ts": "export const logic = 1;\n", "state/usage.test.ts": "",
  });
  fs.mkdirSync(path.join(root, "apps/web/node_modules/@t3tools/contracts"), { recursive: true });
  return root;
};
test("the page gets what a mod wants besides, once, and names what this T3 Code doesn't have", () => {
  const root = t3(), asked = { modules: ["~/Later", "~/AppRoot", "~/state/usage", "react", "~/Gone", "~/Later", "@t3tools/contracts/usage", "left-pad"], wraps: ["~/Later#Later", "~/Later#inner", "~/Gone#useGone"] };
  assert.deepEqual(sortExtras(root, asked), { extras: { modules: ["@t3tools/contracts/usage", "~/Later"], wraps: ["~/Later#Later"] }, gone: ["left-pad", "~/Gone", "~/Gone#useGone", "~/Later#inner"] });
  const file = t3Modules(root, asked);
  assert.match(file, /^import \* as m\d+ from "~\/hooks\/useTheme";$/m);
  assert.match(file, /"~\/Later": \(\) => import\("~\/Later"\)/);
  // What mods use most is in every page, but loads later, too.
  assert.match(t3Modules(root, NOTHING), /"~\/state\/usage": \(\) => import\(/);
  assert.match(t3Modules(root, NOTHING), /"~\/state\/usage\.logic": \(\) => import\(/);
  assert.doesNotMatch(file, /from "~\/(Later|Gone|never|state\/usage)"|usage\.test/);
  assert.match(file, /GONE = \["left-pad","~\/Gone"/);
});
test("one mod's wish that no page can be built with holds up nobody", async () => {
  const wish = { modules: ["~/Later"], wraps: [] }, tried: number[] = [];
  const build = (isPossible: boolean) => async ({ modules }: { modules: readonly string[] }) => { tried.push(modules.length); if (modules.length > 0 && !isPossible) throw new Drift("no", []); return "folder"; };
  assert.deepEqual(await pageWith(wish, build(true)), { folder: "folder", extras: wish });
  assert.deepEqual(await pageWith(wish, build(false)), { folder: "folder", extras: NOTHING, refused: wish });
  assert.deepEqual(tried, [1, 1, 0]);
  // T3 Code itself no longer fits: that is no mod's fault.
  await assert.rejects(pageWith(NOTHING, async () => { throw new Drift("gone", ["root"]); }), /gone/);
  await assert.rejects(pageWith(wish, async () => { throw new Error("the disk is full"); }), /disk/);
});
test("status leads from a mod that wants more of T3 Code to a new page, and where there can't be one to its repair", () => {
  const home = new Home(temp()), next = (refused: readonly string[], installed = false) => nextFor({
    project: { news: null, upgrades: false, isCut: false }, computer: { system: "macOS", supported: true, git: true, freeGB: 99 }, t3: { version: "v1", address: "", isDesktopApp: true, isChecked: true },
    page: { folder: "", madeFor: "v1", fits: true, renewal: null, refused, failed: null }, hub: { runs: true, isSetUp: true, byItself: true, canLast: true, problems: [], freePort: null }, window: true, waiting: [], updates: [],
    mods: [{ id: "board", key: "own/board", title: "Board", version: "1", on: true, places: [], folder: "/x", installed, source: installed ? "https://a.example.org/x" : null, problem: wantsPage(["~/Later"]), asks: false, note: null, command: null }],
  } as unknown as State, home)!;
  assert.deepEqual([next([]).who, next([]).command], ["agent", "node cli/main.ts update"]);
  assert.deepEqual([next([], true).who, next([], true).command], ["agent", "node cli/main.ts update"]);
  assert.match(next(["~/Later"]).command!, /check board/);
  assert.equal(next(["~/Later"], true).who, "user");
});
test("what a page said of such a mod is over once its script runs, and only the page with the key gets the script", async (t) => {
  const home = new Home(temp()).make();
  put(path.join(home.own, "board"), { "mod.json": JSON.stringify(full), "main.tsx": "export default () => {};" });
  put(path.join(home.own, "plain"), { "mod.json": JSON.stringify({ api: 1, title: "Plain", icon: "1", version: "1", places: { panel: "index.html" } }), "index.html": "" });
  const hub = await startHub(home, { port: 0 }), at = `http://127.0.0.1:${hub.port}`, headers = { authorization: `Bearer ${home.key()}` };
  t.after(() => hub.close());
  const mod = async (id: string) => ((await (await fetch(`${at}/mods`, { headers })).json()) as ModInfo[]).find((one) => one.id === id)!;
  const say = async (id: string, what: string, body?: object) => fetch(`${at}${(await mod(id)).base}/${what}`, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await mod("board")).access, "full");
  assert.equal((await mod("plain")).access, undefined);
  for (const id of ["board", "plain"]) { await say(id, "@error", { message: "It uses x", since: Date.now() }); assert.equal((await mod(id)).error, "It uses x"); await say(id, "@runs"); }
  // Of any other mod a page can't say so: it would talk its own mistakes away.
  assert.deepEqual([(await mod("board")).error, (await mod("plain")).error], [undefined, "It uses x"]);
  assert.equal((await fetch(`${at}/full?id=board`)).status, 401);
  assert.equal((await fetch(`${at}/full?id=plain`, { headers })).status, 404);
  // Without T3 Code's sources nothing can make the script, and that is said.
  const answer = await fetch(`${at}/full?id=board`, { headers });
  assert.deepEqual([answer.status, /Run: node cli\/main\.ts update/.test(await answer.text())], [409, true]);
});
