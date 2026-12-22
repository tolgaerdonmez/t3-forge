import fs from "node:fs";
import path from "node:path";
import { Home } from "../../hub/home.ts";
import { readLock, writeLock } from "../../hub/lock.ts";
import { Failed } from "../run.ts";

export default async function remove([id = ""]: string[]) {
  const home = new Home(), { [id]: known, ...rest } = readLock(home.lockFile);
  if (!known) throw new Failed(`"${id}" isn't installed. Your own plugins are folders in ${home.own}; delete the folder.`);
  writeLock(home.lockFile, rest);
  fs.rmSync(path.join(home.installed, id), { recursive: true, force: true });
  console.log(`removed ${id}${fs.existsSync(path.join(home.data, id)) ? `. Its data is still in ${path.join(home.data, id)}` : ""}`);
}
