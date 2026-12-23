/** For the checks of the Branches plugin: folders to make repositories in, and one look at them. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { judge } from "../../plugins/branches/judge.js";
import { lookAt, Memory, repositoryOf, worktrees } from "../../plugins/branches/look.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "branches-test-")));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let made = 0;
export const place = () => { const folder = path.join(root, String(++made)); fs.mkdirSync(folder); return folder; };
export const agent = (title: string, folder: string | null, more: object = {}) => ({ id: `e:${title}`, environmentId: "e", threadId: title, title, link: `[${title}](x)`, status: "idle", section: "active", branch: null, folder, projectFolder: folder, parent: null, activeAt: null, askedAt: null, ...more });
export const commonOf = async (folder: string) => { const { common } = await repositoryOf(folder) as { common: string }; assert.ok(common); return common; };
export async function see(folder: string, threads: object[] = [], wanted?: string, memory = new Memory()) {
  after(() => memory.close());
  const common = await commonOf(folder), facts: any = await lookAt(common, memory, wanted), view: any = judge({ ...facts, trees: await worktrees(common) }, threads);
  return { common, facts, view, row: (branch: string) => view.rows.find((row: any) => row.branch === branch)!, kinds: Object.fromEntries(view.rows.map((row: any) => [row.branch, row.kind])) };
}
/** Everything in the folders, also what git keeps, to show that looking changes nothing. Git marks an object it already has as used by its time. */
export const filesOf = (folder: string) => fs.readdirSync(folder, { recursive: true, encoding: "utf8" }).sort().map((name) => { const at = fs.lstatSync(path.join(folder, name)); return `${name} ${at.isDirectory() ? "" : `${at.size} ${name.includes("/objects/") ? "" : at.mtimeMs}`}`; }).join("\n");
