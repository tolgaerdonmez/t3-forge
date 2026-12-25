import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { NAME } from "../../shared/brand.ts";
import { describeRights, isInnerPath, isModId, NEEDS_NEWER, parseManifest, warning } from "../../shared/manifest.ts";
import { cleanStatus, spoken } from "../../shared/protocol.ts";

const good = { api: 1, title: "Notes", icon: "✎", version: "1.0.0", places: { panel: "index.html" } };
const problems = (raw: unknown) => { const read = parseManifest(raw); return "problems" in read ? read.problems.join("\n") : ""; };

test("a good manifest reads the same", () => {
  assert.deepEqual(parseManifest({ ...good, uses: ["threads", "network:api.example.org"], server: "server.js" }), { manifest: { ...good, uses: ["threads", "network:api.example.org"], server: "server.js" } });
  assert.deepEqual(parseManifest({ ...good, uses: ["usage"] }), { manifest: { ...good, uses: ["usage"] } });
});
test("each mistake is named", () => {
  assert.match(problems([]), /object/);
  assert.match(problems({ ...good, api: 2 }), /"api" must be 1/);
  assert.match(problems({ ...good, title: "" }), /"title"/);
  assert.match(problems({ ...good, places: { window: "a.html" } }), /no "window"; it knows card, panel, modal, line, page, start, top, beside, list, settings/);
  assert.match(problems({ ...good, places: { list: "a.html" } }), /\.js file/);
  assert.match(problems({ ...good, places: { beside: "a.html" } }), /"places\.beside" must be a \.js file/);
  assert.match(problems({ ...good, uses: ["everything"] }), /no "everything"/);
  assert.match(problems({ ...good, permissions: [] }), /unknown: "permissions"/);
});
test("no path leads out of the mod's folder", () => {
  for (const bad of ["../a.html", "/a.html", "a/../../b.html", "a//b.html", "./a.html", "a\\b.html", "", "C:/a.html", "a.html\0"]) assert.equal(isInnerPath(bad), false, JSON.stringify(bad));
  for (const fine of ["a.html", "a/b-c_d.html", "@page.js"]) assert.equal(isInnerPath(fine), true, fine);
  for (const bad of ["*", "https://a.b", "localhost", "a.b/c", "a.b; script-src *", "127.0.0.1"]) assert.match(problems({ ...good, uses: [`network:${bad}`] }), /"uses" has no/, bad);
  for (const bad of ["..", "A", "a b", "-a", ".a", ""]) assert.equal(isModId(bad), false, bad);
});
test("a title can come in other languages", () => {
  const languages = { de: { title: "Notizen" }, "pt-BR": { title: "Notas" } };
  assert.deepEqual(parseManifest({ ...good, uses: [], languages }), { manifest: { ...good, uses: [], languages } });
  assert.match(problems({ ...good, languages: { german: { title: "x" } } }), /no language like/);
  assert.match(problems({ ...good, languages: { de: { icon: "x" } } }), /only a "title"/);
  assert.match(problems({ ...good, languages: { de: { title: "a\nb" } } }), /"languages\.de\.title" must/);
  const status = cleanStatus({ count: 1, line: "New", languages: { pt: { line: "Novo", action: 5 }, fr: "x", de: {} } });
  assert.deepEqual(status, { count: 1, line: "New", languages: { pt: { line: "Novo" } } });
  assert.equal(spoken(status, "pt-BR").line, "Novo");
  assert.equal(spoken(status, "ja").line, "New");
});
test("the strongest right comes first", () => {
  assert.deepEqual(describeRights({ ...good, uses: ["threads", "network:a.example.org"], server: "s.js" }).map((right) => right.split(" ")[0]), ["runs", "talks", "reads"]);
  assert.match(describeRights({ ...good, uses: [], places: { beside: "a.js" } }).join(), /threads you open/);
  assert.match(describeRights({ ...good, uses: ["usage"] }).join(), /reads what your agents cost and how much of your limits is left/);
  assert.match(warning({ uses: ["usage"], places: { panel: "a.html" } }), /what your agents cost .* can get that out/);
});
test("the project's name is written in one place", () => {
  const root = path.join(import.meta.dirname, "../..");
  for (const folder of ["api", "cli", "host", "hub", "seams", "shared", "mods", "template"])
    for (const file of fs.existsSync(path.join(root, folder)) ? fs.readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" }) : [])
      if (fs.statSync(path.join(root, folder, file)).isFile() && file !== "brand.ts") assert.doesNotMatch(fs.readFileSync(path.join(root, folder, file), "utf8"), new RegExp(NAME), `${folder}/${file}`);
});
test("only the exact word of a version that is too old calls for an upgrade", () => {
  const refused = (raw: object) => { const read = parseManifest(raw, "0.2.0"); return "problems" in read ? read.problems : []; };
  assert.equal(NEEDS_NEWER.test(refused({ ...good, forge: ">=99.0" }).join()), true);
  for (const raw of [{ ...good, uses: ["it needs foo or newer"] }, { ...good, "it needs foo or newer": 1 }]) assert.equal(NEEDS_NEWER.test(refused(raw).join("\n")), false);
});
test("package.json and the first entry of CHANGELOG.md name the same version", () => {
  const root = path.join(import.meta.dirname, "../.."), { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string };
  assert.match(fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8"), new RegExp(`^## ${version.replaceAll(".", "\\.")}(?:, not released yet)?$`, "m"));
});
test("a line for one thread is cleaned like the one for all, and an empty one stays", () => {
  assert.deepEqual(cleanStatus({ line: "All", threads: { a: { line: "Two", action: "Show", html: "<b>", languages: { tr: { line: "İki" } } }, b: {}, c: "x" } }), { line: "All", threads: { a: { line: "Two", action: "Show", languages: { tr: { line: "İki" } } }, b: {}, c: {} } });
  assert.deepEqual(cleanStatus({ threads: { a: { line: "x", show: { id: "n", seconds: 1 } }, b: { show: { id: "n", seconds: 9999 } }, c: { show: { id: 5, seconds: 5 } }, d: { show: { id: "n", seconds: "x" } } } }).threads, { a: { line: "x", show: { id: "n", seconds: 3 } }, b: { show: { id: "n", seconds: 300 } }, c: {}, d: {} });
  assert.deepEqual(cleanStatus({ threads: 5 }), {});
  assert.equal(cleanStatus({ threads: { a: { line: "x".repeat(500) } } }).threads!.a!.line!.length, 200);
});
