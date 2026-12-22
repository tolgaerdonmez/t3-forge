import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { connection, Home } from "../../hub/home.ts";
import { CONNECTION_FILE } from "../../shared/brand.ts";
import { checkContract } from "../build.ts";
import { pageFor } from "../pages.ts";
import { step } from "../run.ts";
import { fetchUpstream, pinned } from "../upstream.ts";

/** Into the folder T3 Code opens, or into `--out` without the key. */
export default async function command(args: string[]) {
  const { values } = parseArgs({ args, options: { out: { type: "string" } } });
  const upstream = pinned(), checkout = await step(`T3 Code ${upstream.tag}`, () => fetchUpstream(upstream));
  await step("contract", () => checkContract(checkout));
  const home = values.out === undefined ? new Home() : null, out = values.out ?? home!.page;
  const page = await step("build", () => pageFor(upstream.commit));
  replaceFolder(page, out);
  if (home) writeConnection(home, out);
  console.log(`page in ${path.resolve(out)}`);
}
/** Next to its place first, then by name: T3 Code watches this folder and must never see half of it. */
export function replaceFolder(from: string, to: string) {
  fs.rmSync(`${to}.new`, { recursive: true, force: true });
  fs.cpSync(from, `${to}.new`, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  if (fs.existsSync(to)) { fs.rmSync(`${to}.old`, { recursive: true, force: true }); fs.renameSync(to, `${to}.old`); }
  fs.renameSync(`${to}.new`, to);
  fs.rmSync(`${to}.old`, { recursive: true, force: true });
}
export const writeConnection = (home: Home, page: string) => fs.writeFileSync(path.join(page, CONNECTION_FILE), JSON.stringify(connection(home)), { mode: 0o600 });
