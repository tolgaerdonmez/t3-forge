import { Home } from "../../hub/home.ts";
import { NAME } from "../../shared/brand.ts";
import { triedAnd } from "../news.ts";
import { answer, say } from "../run.ts";
import { stateOf } from "../state.ts";

/** Changes nothing. Exits with 0 also when something is missing: that is an answer, not a mistake. */
export default async function status() {
  const state = await stateOf(new Home()), { project, computer, t3, page, hub, window, mods, waiting, updates, blocked, next } = state;
  const line = (good: boolean, name: string, text: string) => say(`${good ? "ok   " : "     "} ${name.padEnd(8)} ${text}`);
  say(`${NAME} ${project.version} in ${project.folder}\n`);
  line(computer.supported && computer.git, "computer", `${computer.system}${computer.git ? "" : ", no git"}, ${computer.freeGB} GB free`);
  line(t3?.isDesktopApp === true, "T3 Code", t3 ? `${t3.version}${t3.isDesktopApp ? "" : ", not the desktop app's own"}` : "doesn't answer");
  line(page.fits || page.renewal !== null, "page", page.madeFor ? `for ${page.madeFor}, ${page.folder}` : "not built");
  if (page.renewal) say(`      ${page.renewal.what}.\n      Next time in the hour after ${new Date(page.renewal.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}. Now: ${page.renewal.command}`);
  line(hub.runs && hub.problems.length === 0, "hub", `${hub.runs ? "runs" : "is off"}${hub.byItself ? ", by itself" : hub.runs ? ", started by hand" : ""}`);
  for (const problem of hub.problems) say(`      ${problem.replace(/\n/g, "\n      ")}`);
  line(window, "window", window ? "shows the mods" : "doesn't show them");
  if (project.news?.failed) line(false, "new", `${triedAnd(project.news)}. ${project.version} is still in use. Nothing to do until a newer one is out${project.report ? `\n      What it said: ${project.report}` : ""}`);
  else if (project.news) line(false, "new", `${NAME} ${project.news.version}, made for T3 Code ${project.news.t3}. Bring it: node cli/main.ts upgrade ${project.news.version}`);
  for (const mod of mods) { line(mod.problem === null, "mod", `${mod.id} ${mod.version}${mod.installed ? ", installed" : ""}${mod.on ? "" : ", off"}`); if (mod.problem) say(`      ${mod.problem}`); if (mod.note) say(`      ${mod.note}. To change that: ${mod.command}`); }
  for (const { id, version, before } of updates) line(false, "new", `${id} ${version}, ${before!.version} is installed. The user finds it in T3 Code's Settings → Mods`);
  for (const { id, what } of blocked) line(false, "new", `${id}: ${what}`);
  for (const ask of waiting) line(false, "waits", `${ask.id} ${ask.version}, for a yes in T3 Code's sidebar`);
  say(next ? `\nNext${next.who === "user" ? ", by the user" : ""}: ${next.what}${next.command ? `\n  ${next.command}` : ""}` : "\nEverything is set up.");
  answer(state);
}
