import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { connection, Home } from "../../hub/home.ts";
import { CONNECTION_FILE } from "../../shared/brand.ts";
import { build, checkContract } from "../build.ts";
import { step } from "../run.ts";
import { fetchUpstream, pinned } from "../upstream.ts";

/** Into the folder T3 Code opens, or into `--out` without the key. */
export default async function command(args: string[]) {
  const { values } = parseArgs({ args, options: { out: { type: "string" } } });
  const upstream = pinned(), checkout = await step(`T3 Code ${upstream.tag}`, () => fetchUpstream(upstream));
  await step("contract", () => checkContract(checkout));
  const home = values.out === undefined ? new Home() : null, out = values.out ?? home!.page;
  await step("build", () => build(checkout, out));
  if (home) writeConnection(home, out);
  console.log(`page in ${path.resolve(out)}`);
}
export const writeConnection = (home: Home, page: string) => fs.writeFileSync(path.join(page, CONNECTION_FILE), JSON.stringify(connection(home)), { mode: 0o600 });
