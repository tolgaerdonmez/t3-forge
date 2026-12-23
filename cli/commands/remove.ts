import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { readLock, writeLock } from "../../hub/lock.ts";
import { answer, Failed, say } from "../run.ts";

export default async function remove([id = ""]: string[]) {
  const home = new Home(), { [id]: known, ...rest } = readLock(home.lockFile);
  if (!known) throw new Failed(`"${id}" isn't installed`, `Installed: ${Object.keys(rest).join(", ") || "none"}. The user's own plugins are folders in ${home.own}: ask them, then delete the folder`);
  writeLock(home.lockFile, rest);
  fs.rmSync(path.join(home.installed, id), { recursive: true, force: true });
  const data = path.join(home.data, id), kept = fs.existsSync(data) ? data : null;
  say(`removed ${id}${kept ? `. Its data is still in ${kept}` : ""}`);
  answer({ ok: true, removed: id, keptData: kept });
}
