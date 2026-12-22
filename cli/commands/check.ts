import { parseArgs } from "node:util";
import { type Group, GROUPS, runChecks } from "../checks.ts";
import { Failed } from "../run.ts";
import { pinned, resolve } from "../upstream.ts";

export default async function check(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { t3: { type: "string" } } });
  const unknown = positionals.filter((name) => !GROUPS.includes(name as Group));
  if (unknown.length > 0) throw new Failed(`Unknown: ${unknown.join(", ")}. There are ${GROUPS.join(", ")}.`);
  await runChecks(values.t3 === undefined ? pinned() : await resolve(values.t3), positionals.length > 0 ? (positionals as Group[]) : GROUPS);
}
