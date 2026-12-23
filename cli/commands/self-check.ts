import { parseArgs } from "node:util";
import { type Group, GROUPS, runChecks } from "../checks.ts";
import { Failed, tell } from "../run.ts";
import { pin, pinned, resolve } from "../upstream.ts";

export default async function selfCheck(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { t3: { type: "string" }, commit: { type: "string" }, pin: { type: "boolean" } } });
  const unknown = positionals.filter((name) => !GROUPS.includes(name as Group));
  if (unknown.length > 0) throw new Failed(`Unknown: ${unknown.join(", ")}. There are ${GROUPS.join(", ")}.`);
  if (values.pin && positionals.length > 0) throw new Failed("--pin needs every check");
  // With a commit it is that one, wherever the tag points by now.
  const upstream = values.t3 === undefined ? pinned() : values.commit ? { ...pinned(), tag: values.t3, commit: values.commit } : await resolve(values.t3);
  await runChecks(upstream, positionals.length > 0 ? (positionals as Group[]) : GROUPS);
  if (values.pin) { pin(upstream); tell(`upstream.json: ${upstream.tag}`); }
}
