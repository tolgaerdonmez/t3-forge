/** The page T3 Code's window shows, and what it was made from. */
import fs from "node:fs";
import path from "node:path";
import { connection, type Home } from "../hub/home.ts";
import { CONNECTION_FILE } from "../shared/brand.ts";
import { ROOT } from "./run.ts";
import { fingerprint } from "./pages.ts";
import type { Extras } from "../seams/t3-modules.ts";
import { DAY, type Upstream } from "./upstream.ts";

export interface PageInfo { readonly tag: string; readonly commit: string; readonly fingerprint: string; readonly builtAt: string; /** What mods wanted in it. */ readonly extras?: Extras; /** What they wanted, and no page could be built with. */ readonly refused?: Extras }
export const pageInfo = (home: Home): PageInfo | null => (fs.existsSync(home.pageInfo) && fs.existsSync(path.join(home.page, "index.html")) ? (JSON.parse(fs.readFileSync(home.pageInfo, "utf8")) as PageInfo) : null);

/**
 * T3 Code brings several nightlies a day, and fitting the page to one takes long and reloads the window. A page goes on working
 * with the next ones, so by itself it is renewed a day later. Null: nothing to wait for.
 */
export function waitsUntil(made: PageInfo | null, version: string): Date | null {
  // Made from an older state of this project it doesn't wait: that may be the repair.
  if (made === null || made.tag === version || !version.includes("-nightly.") || made.fingerprint !== fingerprint(made.commit, made.extras)) return null;
  const until = new Date(Date.parse(made.builtAt) + DAY);
  return until.getTime() > Date.now() ? until : null;
}

/** Made next to its place, then moved there: T3 Code watches this folder and must never see half of it. The key lies only in here. */
export function installPage(home: Home, from: string, upstream: Upstream, made: Pick<PageInfo, "fingerprint" | "extras" | "refused">) {
  const fresh = `${home.page}.new`, old = `${home.page}.old`;
  for (const folder of [fresh, old]) fs.rmSync(folder, { recursive: true, force: true });
  fs.cpSync(from, fresh, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  fs.chmodSync(fresh, 0o700);
  fs.writeFileSync(path.join(fresh, CONNECTION_FILE), JSON.stringify({ ...connection(home), project: ROOT }), { mode: 0o600 });
  // T3 Code tells a new page by the time of this file.
  const now = new Date();
  fs.utimesSync(path.join(fresh, "index.html"), now, now);
  if (fs.existsSync(home.page)) fs.renameSync(home.page, old);
  fs.renameSync(fresh, home.page);
  fs.rmSync(old, { recursive: true, force: true });
  fs.writeFileSync(home.pageInfo, `${JSON.stringify({ tag: upstream.tag, commit: upstream.commit, ...made, builtAt: now.toISOString() } satisfies PageInfo, null, 2)}\n`);
}
