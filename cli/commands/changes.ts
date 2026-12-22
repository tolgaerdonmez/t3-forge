import { POINTS } from "../../seams/points.ts";
import { Failed } from "../run.ts";
import { changesIn, pinned, resolve } from "../upstream.ts";

export default async function changes([key, version = "newest"]: string[]) {
  const points = key === "all" ? POINTS : POINTS.filter((point) => point.key === key);
  if (points.length === 0) throw new Failed(`changes <point> [version]\n\n${POINTS.map((point) => `  ${point.key.padEnd(9)} ${point.name}, ${point.gives}`).join("\n")}\n  all`);
  const from = pinned(), to = await resolve(version);
  console.log((await changesIn(points.map((point) => point.file), from.commit, to.commit)).trim() || `Nothing changed there from ${from.tag} to ${to.tag}.`);
}
