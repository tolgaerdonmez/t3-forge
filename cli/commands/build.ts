/** The page as a folder, without a key, for looking at it or for another host. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { checkContract } from "../build.ts";
import { pageFor } from "../pages.ts";
import { Failed, step } from "../run.ts";
import { fetchUpstream, pinned, resolve } from "../upstream.ts";

export default async function build(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { t3: { type: "string" } } }), [out] = positionals;
  if (out === undefined) throw new Failed("build <folder>: where should the page go?");
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0) throw new Failed(`${out} isn't empty`);
  const upstream = values.t3 === undefined ? pinned() : await resolve(values.t3), checkout = await step(`T3 Code ${upstream.tag}`, () => fetchUpstream(upstream));
  await step("contract", () => checkContract(checkout));
  fs.cpSync(await step("build", () => pageFor(upstream.commit)), out, { recursive: true });
  console.log(`page in ${path.resolve(out)}`);
}
