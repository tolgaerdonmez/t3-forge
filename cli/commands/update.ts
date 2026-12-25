/** One command for everything: which T3 Code is installed, does the host fit it, build, check, and only then change the page. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { POINTS } from "../../seams/points.ts";
import { NAME } from "../../shared/brand.ts";
import { alone, readCut } from "../alone.ts";
import { Drift } from "../build.ts";
import { forgetLooks, type Group, Red, runChecks } from "../checks.ts";
import { installPage, pageInfo, waitsUntil } from "../install-page.ts";
import { lookForMods } from "../mod-news.ts";
import { isOld, look, readNews } from "../news.ts";
import { extrasOf, isSame, pageWith } from "../full.ts";
import { fingerprint, pageFor } from "../pages.ts";
import { NOTHING } from "../../seams/t3-modules.ts";
import { answer, CACHE, Failed, step, tell } from "../run.ts";
import { runningT3 } from "../t3.ts";
import { changesIn, cleanUp, pinned, resolve, type Upstream } from "../upstream.ts";

export default async function update(args: string[]) {
  const { values } = parseArgs({ args, options: { t3: { type: "string" }, again: { type: "boolean" }, thorough: { type: "boolean" }, "by-timer": { type: "boolean" } } }), byTimer = values["by-timer"] === true;
  const home = new Home(), version = values.t3 ?? (await runningT3(home))?.version, now = pageInfo(home);
  if (byTimer && readCut(home)) return (await import("./upgrade.ts")).default([]);
  // Nobody has tried ours with that version, and no page is made for it: a newer one of ours may know it.
  const isStranger = version !== undefined && version !== pinned().tag && now?.tag !== version && !waitsUntil(now, version);
  if ((byTimer || isStranger) && !values.again) {
    const { news } = await look(home, isStranger);
    // Ours first: no mod's address may stand in the way of it.
    if (byTimer && news && !news.failed && home.config().upgrades) return (await import("./upgrade.ts")).default([]);
    if (byTimer && isOld(readNews(home)?.modsLookedAt)) await lookForMods(home, true);
    // Trying it with ours would take minutes and a browser, and the answer is there already.
    if (isStranger && news?.t3 === version && !news.failed) {
      if (byTimer) return;
      throw new Failed(`${NAME} ${news.version} is out and made for T3 Code ${version}, this one isn't`, `${home.config().upgrades ? "" : "It is new code of this project. Ask the user, then: "}node cli/main.ts upgrade ${news.version}. To try it with this one all the same: node cli/main.ts update --again`);
    }
  }
  if (version === undefined) {
    // A timer has news, or nothing to say: T3 Code is often closed.
    if (byTimer) return;
    throw new Failed("No T3 Code answers on this computer", "Open its desktop app. For another version name it: update --t3 v0.1.17");
  }
  // A person or an agent that asks gets it at once.
  if (byTimer && waitsUntil(now, version)) return;
  const upstream = await resolve(version), asked = await extrasOf(home, upstream);
  // What no page could be built with isn't tried every hour. A change of any mod that uses it asks anew.
  const isRefused = isSame(asked, now?.refused) && now?.commit === upstream.commit && !values.again, extras = isRefused ? (now?.extras ?? NOTHING) : asked, wanted = fingerprint(upstream.commit, extras);
  await cleanUp([upstream, pinned()]);
  if (now?.fingerprint === wanted && !values.again) {
    fs.rmSync(home.updateFailed, { force: true });
    if (!byTimer) tell(`up to date: the page fits T3 Code ${upstream.tag}\n${home.page}`);
    return answer({ ok: true, t3: upstream.tag, page: home.page, changed: false });
  }
  // A timer may call this every hour. Trying the same thing again would only heat the computer.
  if (!values.again && fs.existsSync(home.updateFailed) && fs.readFileSync(home.updateFailed, "utf8").includes(wanted)) {
    if (byTimer) return;
    throw new Failed(`The page for T3 Code ${upstream.tag} already failed, see ${home.updateFailed}`, REPAIR);
  }
  // Every check passed for the version that upstream.json names before it was written there. Doing it again would cost everybody a browser and minutes.
  const isKnown = upstream.commit === pinned().commit && !values.thorough;
  await alone(home.make(), "update", async () => {
    try { await check(upstream, isKnown ? ["contract"] : ["contract", "behaviour", "same", "looks"]); }
    catch (error) {
      if (!(error instanceof Drift || error instanceof Red)) throw error;
      fs.writeFileSync(home.updateFailed, await report(error, upstream, now?.commit ?? pinned().commit, now?.tag ?? pinned().tag, wanted));
      throw new Failed(`T3 Code ${upstream.tag} doesn't fit yet. ${now ? `The page for ${now.tag} stays` : "There is no page yet"}.\nWhat broke: ${home.updateFailed}`, REPAIR);
    }
    const page = await pageWith(extras, (more) => step(`page for T3 Code ${upstream.tag}`, () => pageFor(upstream.commit, { extras: more })), now?.extras ?? NOTHING), refused = page.refused ?? (isRefused ? now?.refused : undefined);
    installPage(home, page.folder, upstream, { fingerprint: fingerprint(upstream.commit, page.extras), extras: page.extras, ...(refused ? { refused } : {}) });
    fs.rmSync(home.updateFailed, { force: true });
  });
  tell(`the page fits T3 Code ${upstream.tag}\n${home.page}`);
  answer({ ok: true, t3: upstream.tag, page: home.page, changed: true });
}
const REPAIR = "The project has to adapt first. A newer version is looked for every hour, and `node cli/main.ts status` says when there is one. T3 Code's own page always works: View → Restore Bundled Frontend";

/** Other pictures alone are no reason to stay behind: T3 Code changes its colors and sizes, too. */
async function check(upstream: Upstream, groups: readonly Group[]) {
  try { await runChecks(upstream, groups); }
  catch (error) {
    if (!(error instanceof Red) || error.failures.length === 0 || error.failures.some(({ group }) => group !== "looks")) throw error;
    tell(`note  our parts look different than before, see ${path.join(CACHE, "test-results")}`);
    forgetLooks();
  }
}

async function report(error: Drift | Red, upstream: Upstream, from: string, fromTag: string, wanted: string): Promise<string> {
  const points = POINTS.filter((point) => error instanceof Drift && error.points.includes(point.key)), looked = points.length > 0 ? points : POINTS;
  const diff = await changesIn(looked.map((point) => point.file), from, upstream.commit).catch((failed) => `Could not be read: ${failed}`);
  return `# The host doesn't fit T3 Code ${upstream.tag}

${points.length > 0 ? points.map((point) => `- Attach point \`${point.key}\`: ${point.name} in ${point.file}. Without it: ${point.gives}.`).join("\n") : error instanceof Red ? error.failures.map(({ group, name }) => `- ${group}: ${name}`).join("\n") : "- No single attach point can be named."}

## What the check said

\`\`\`
${error.message.trim().slice(0, 6000)}
\`\`\`

## What T3 Code changed there, ${fromTag} to ${upstream.tag}

\`\`\`diff
${diff.trim().slice(0, 40_000) || "Nothing in the files of the attach points. Look at who uses them."}
\`\`\`

Next: \`node cli/main.ts status\` says whether there is a newer version of this project, and whose turn it is. Whoever repairs the project itself goes on with its AGENTS.md, "When T3 Code changed". Until then the last good page stays. If it misbehaves with the new version, View → Restore Bundled Frontend.

<!-- ${wanted} -->
`;
}
