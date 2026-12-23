/** The page T3 Code's window shows, and what it was made from. */
import fs from "node:fs";
import path from "node:path";
import { connection, type Home } from "../hub/home.ts";
import { CONNECTION_FILE } from "../shared/brand.ts";
import { ROOT } from "./run.ts";
import type { Upstream } from "./upstream.ts";

export interface PageInfo { readonly tag: string; readonly commit: string; readonly fingerprint: string; readonly builtAt: string }
export const pageInfo = (home: Home): PageInfo | null => (fs.existsSync(home.pageInfo) && fs.existsSync(path.join(home.page, "index.html")) ? (JSON.parse(fs.readFileSync(home.pageInfo, "utf8")) as PageInfo) : null);

/** Made next to its place, then moved there: T3 Code watches this folder and must never see half of it. The key lies only in here. */
export function installPage(home: Home, from: string, upstream: Upstream, fingerprint: string) {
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
  fs.writeFileSync(home.pageInfo, `${JSON.stringify({ tag: upstream.tag, commit: upstream.commit, fingerprint, builtAt: now.toISOString() } satisfies PageInfo, null, 2)}\n`);
}
