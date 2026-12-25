/** One word for one thing. Until December 2026 a mod had another name here, and so had the project. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.join(import.meta.dirname, "../.."), OLD = new RegExp(["plug", "-?in|t3[-_]?plug"].join(""), "i");
/** What others call their own things. */
const THEIRS: Readonly<Record<string, RegExp>> = {
  "README.md": new RegExp(`${["plug", "ins"].join("")} (for its interface[.,]|of its own, \\[#40222\\])`, "g"),
  "cli/build.ts": new RegExp(`${["plug", "ins"].join("")}: \\[seams\\(|base\\.${["plug", "ins"].join("")}\\]`, "g"),
  "hub/full.ts": new RegExp(`${["plug", "ins"].join("")}: \\[\\{ name: "mod"`, "g"),
  "tests/support/desktop/app.ts": new RegExp(`${["plug", "ins"].join("")}: \\[resolver\\]`, "g"),
  "tests/looks/kit/theirs.ts": new RegExp(`${["plug", "ins"].join("")}: \\[\\{ name: "vite's own"`, "g"),
};
const OTHERS = new Set([".git", ".cache", "node_modules", "test-results", "playwright-report", "pnpm-lock.yaml"]);

test("nothing goes by its old name", () => {
  const found: string[] = [];
  const look = (folder: string) => {
    for (const entry of fs.readdirSync(path.join(ROOT, folder), { withFileTypes: true })) {
      const file = path.posix.join(folder, entry.name);
      if (folder === "" && OTHERS.has(entry.name)) continue;
      if (OLD.test(entry.name)) found.push(file);
      if (entry.isDirectory()) look(file);
      else if (entry.isFile()) {
        const bytes = fs.readFileSync(path.join(ROOT, file));
        // Pictures.
        if (bytes.includes(0)) continue;
        bytes.toString("utf8").replace(THEIRS[file] ?? /(?!)/g, "").split("\n").forEach((line, at) => { if (OLD.test(line)) found.push(`${file}:${at + 1} ${line.trim().slice(0, 120)}`); });
      }
    }
  };
  look("");
  assert.deepEqual(found, []);
});
