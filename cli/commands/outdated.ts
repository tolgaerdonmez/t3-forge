import { Home } from "../../hub/home.ts";
import { readLock } from "../../hub/lock.ts";
import { lookForMods, newRights, updatesIn } from "../mod-news.ts";
import { blockedIn, describeBlocked, look as lookForForge } from "../news.ts";
import { answer, say } from "../run.ts";

/** `isLoud`: the user asked for the updates, so they stand in the sidebar. */
async function look(isLoud: boolean) {
  const home = new Home().make(), installed = Object.keys(readLock(home.lockFile)), unreachable = await lookForMods(home, !isLoud), updates = updatesIn(home);
  // Is what a mod waits for there by now?
  if (Object.values(blockedIn(home)).some(({ needs }) => needs !== undefined)) await lookForForge(home, true);
  const refused = blockedIn(home);
  for (const update of updates) say(`new    ${update.id}  ${update.before!.version} → ${update.version}, from ${update.source}\n      ${update.files?.length ?? 0} files differ: ${(update.files ?? []).slice(0, 12).join("  ")}${newRights(update).map((right) => `\n      NEW: ${right}`).join("")}`);
  for (const id of unreachable) say(`note   ${id}: its address didn't answer`);
  for (const [id, one] of Object.entries(refused)) say(`note   ${id}: ${describeBlocked(one)}`);
  if (updates.length === 0) say(installed.length === 0 ? "No mods are installed" : unreachable.length + Object.keys(refused).length > 0 ? "Nothing newer to install was found" : "Every installed mod is the newest");
  const what = `Read what differs: the new files are in ${home.incoming}, the installed ones in ${home.installed}. Tell the user what changed, in plain words, and what is new in what they may do. Then they press Update, ${updates.some(({ quiet }) => !quiet) ? "at the bottom of T3 Code's sidebar" : "in T3 Code's Settings → Mods"}. No command does that for them`;
  answer({ ok: true, updates: updates.map((update) => ({ ...update, newRights: newRights(update) })), unreachable, refused: Object.fromEntries(Object.entries(refused).map(([id, one]) => [id, describeBlocked(one)])), next: updates.length === 0 ? null : { who: "agent", what } });
  if (updates.length > 0) say(`\nNext: ${what}`);
}
export default () => look(false);
export const updateMods = () => look(true);
