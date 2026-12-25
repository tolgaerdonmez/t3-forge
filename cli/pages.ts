/** Built pages, kept by what went into them. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { type Extras, NOTHING } from "../seams/t3-modules.ts";
import { build } from "./build.ts";
import { CACHE, ROOT } from "./run.ts";
import { checkoutOf } from "./upstream.ts";

const PAGES = path.join(CACHE, "pages"), KEEP = 3;

/** Names what a page is made of: T3 Code's commit, our own code, and what mods want in it. */
export function fingerprint(commit: string, extras = NOTHING): string {
  const hash = createHash("sha256").update(commit);
  if (extras.modules.length + extras.wraps.length > 0) hash.update(JSON.stringify([extras.modules, extras.wraps]));
  for (const part of ["host", "shared", "seams", "patches", "cli/build.ts"]) {
    const start = path.join(ROOT, part);
    for (const file of fs.statSync(start).isFile() ? [""] : fs.readdirSync(start, { recursive: true, encoding: "utf8" }).sort())
      if (fs.statSync(path.join(start, file)).isFile()) hash.update(file).update(fs.readFileSync(path.join(start, file)));
  }
  return hash.digest("hex").slice(0, 16);
}

export async function pageFor(commit: string, { plain = false, extras = NOTHING }: { plain?: boolean; extras?: Extras } = {}): Promise<string> {
  const page = path.join(PAGES, plain ? `plain-${commit.slice(0, 12)}` : `ours-${fingerprint(commit, extras)}`);
  if (!fs.existsSync(page)) await build(checkoutOf(commit), page, { plain, extras });
  const now = new Date();
  fs.utimesSync(page, now, now);
  for (const old of fs.readdirSync(PAGES).map((name) => path.join(PAGES, name)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs).slice(KEEP)) fs.rmSync(old, { recursive: true, force: true });
  return page;
}
