/** One command for everything: which T3 Code is installed, does the host fit it, build, check, and only then change the page. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Home } from "../../hub/home.ts";
import { POINTS } from "../../seams/points.ts";
import { Drift } from "../build.ts";
import { forgetLooks, type Group, Red, runChecks } from "../checks.ts";
import { installPage, pageInfo } from "../install-page.ts";
import { fingerprint, pageFor } from "../pages.ts";
import { CACHE, Failed } from "../run.ts";
import { changesIn, cleanUp, pinned, resolve, type Upstream } from "../upstream.ts";

/** Asks the running T3 Code, which needs no sign-in for it. */
export async function installedVersion(t3: string): Promise<string> {
  const answer = (await fetch(`${t3}/.well-known/t3/environment`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json()).catch(() => null)) as { serverVersion?: unknown } | null;
  const version = answer?.serverVersion;
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+[\w.-]*$/.test(version)) throw new Failed(`T3 Code doesn't answer at ${t3}. Open it, set "t3" in config.json, or name the version: update --t3 v0.1.17`);
  return `v${version}`;
}

export default async function update(args: string[]) {
  const { values } = parseArgs({ args, options: { t3: { type: "string" }, again: { type: "boolean" }, quick: { type: "boolean" }, "by-timer": { type: "boolean" } } }), byTimer = values["by-timer"] === true;
  const home = new Home(), version = values.t3 ?? (await installedVersion(home.config().t3).catch((error) => { if (byTimer) return null; throw error; }));
  // A timer has news, or nothing to say: T3 Code is often closed.
  if (version === null) return;
  const upstream = await resolve(version), wanted = fingerprint(upstream.commit), now = pageInfo(home);
  await cleanUp([upstream, pinned()]);
  if (now?.fingerprint === wanted && !values.again) {
    fs.rmSync(home.updateFailed, { force: true });
    return byTimer ? undefined : console.log(`up to date: the page fits T3 Code ${upstream.tag}\n${home.page}`);
  }
  // A timer may call this every hour. Trying the same thing again would only heat the computer.
  if (!values.again && fs.existsSync(home.updateFailed) && fs.readFileSync(home.updateFailed, "utf8").includes(wanted)) {
    if (byTimer) return;
    throw new Failed(`This already failed, see ${home.updateFailed}. To try again: update --again`);
  }
  await alone(home, async () => {
    try { await check(upstream, values.quick ? ["contract"] : ["contract", "behaviour", "same", "looks"]); }
    catch (error) {
      if (!(error instanceof Drift || error instanceof Red)) throw error;
      fs.writeFileSync(home.updateFailed, await report(error, upstream, now?.commit ?? pinned().commit, now?.tag ?? pinned().tag, wanted));
      throw new Failed(`T3 Code ${upstream.tag} doesn't fit yet. ${now ? `The page for ${now.tag} stays` : "There is no page yet"}.\nWhat broke: ${home.updateFailed}`);
    }
    installPage(home, await pageFor(upstream.commit), upstream, wanted);
    fs.rmSync(home.updateFailed, { force: true });
  });
  console.log(`the page fits T3 Code ${upstream.tag}\n${home.page}`);
}

/** Other pictures alone are no reason to stay behind: T3 Code changes its colors and sizes, too. */
async function check(upstream: Upstream, groups: readonly Group[]) {
  try { await runChecks(upstream, groups); }
  catch (error) {
    if (!(error instanceof Red) || error.failures.length === 0 || error.failures.some(({ group }) => group !== "looks")) throw error;
    console.log(`note  our parts look different than before, see ${path.join(CACHE, "test-results")}`);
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

Next: AGENTS.md, "When T3 Code changed". Until then the last good page stays. If it misbehaves with the new version, View → Restore Bundled Frontend.

<!-- ${wanted} -->
`;
}

/** A timer and a person may start this at the same moment. */
async function alone(home: Home, work: () => Promise<void>) {
  const file = path.join(home.root, "update.pid"), other = Number(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : 0);
  if (other > 0 && other !== process.pid) {
    let alive = true;
    try { process.kill(other, 0); } catch { alive = false; }
    if (alive) throw new Failed(`Another update is running (${other})`);
  }
  fs.writeFileSync(file, String(process.pid));
  try { await work(); } finally { fs.rmSync(file, { force: true }); }
}
