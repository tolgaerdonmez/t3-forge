/** Opens a mod the way T3 Code would, in a hub of its own, and tells everything that is wrong with it. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readAnswer } from "../host/list/arrange.ts";
import { Home } from "../hub/home.ts";
import { type Hub, startHub } from "../hub/hub.ts";
import { checksum } from "../hub/lock.ts";
import { VERSION } from "../hub/version.ts";
import { describeRights, drawnBy, isModId, type Manifest, missingForge, parseManifest, type Place, type Script, SCRIPTS } from "../shared/manifest.ts";
import type { FromMod, ThreadInfo, Usage } from "../shared/protocol.ts";
import { lookAt, lookAtStyles } from "./design-check.ts";
import { allowedLooks, walk } from "./design-walk.ts";
import { prepareBrowser } from "./checks.ts";
import { fitOf, fullManifest } from "./full.ts";
import { step } from "./run.ts";
import { fetchUpstream, pinned, type Upstream } from "./upstream.ts";
import { modAddress, startStand, THEMES, thread } from "./stand/stand.ts";

/** Sizes a place has in T3 Code: on a desktop, and the narrowest one. */
const SIZES: Record<Exclude<Place, Script>, readonly (readonly [string, number, number])[]> = {
  card: [["wide", 640, 400], ["narrow", 320, 400]], panel: [["wide", 540, 760], ["narrow", 340, 760]], line: [["wide", 640, 400], ["narrow", 320, 400]], modal: [["wide", 1240, 780], ["narrow", 390, 760]], top: [["wide", 370, 240], ["narrow", 190, 240]], page: [["wide", 1000, 760], ["narrow", 390, 760]], start: [["upright", 390, 612], ["on its side", 750, 290]], settings: [["wide", 440, 600], ["narrow", 320, 600]],
};
const THREADS: ThreadInfo[] = [
  thread("Plan the release", { status: "working", pinned: true, section: "pinned", branch: "release" }), thread("Research", { unseen: true }), thread("Tidy the docs", { status: "waiting-for-you" }),
  thread("Fix the <login> page", { status: "failed", project: "other", askedAt: "2030-01-02T00:00:00Z" }), thread("An old one", { section: "settled" }),
];

const SPEND = { costUsd: 12.4, tokens: 48_200_000, inputTokens: 47_000_000, cachedTokens: 44_100_000, cacheSavedUsd: 71.5, isPartial: false, services: [{ service: "claudeAgent", name: "Claude Code", costUsd: 9.1, tokens: 31_000_000 }, { service: "codex", name: "Codex", costUsd: 3.3, tokens: 17_000_000 }, { service: "opencode", name: "OpenCode", costUsd: 0, tokens: 200_000 }] };
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const USAGE: Usage = { today: SPEND, week: { ...SPEND, costUsd: 80.2, tokens: 310_000_000 }, limits: [
  { service: "claudeAgent", name: "Claude Code", windows: [{ id: "five_hour", kind: "session", label: "Session", usedPercent: 91, minutes: 300, resetsAt: inMinutes(48) }, { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: 73, minutes: 10_080, resetsAt: inMinutes(5520) }] },
  { service: "codex", name: "Codex", windows: [{ id: "session", kind: "session", label: "Session", usedPercent: 0, minutes: 300, resetsAt: null }] },
] };

export interface Checked { readonly problems: string[]; /** Where it leaves T3 Code's look. */ readonly warnings: string[]; readonly notes: string[]; readonly pictures: string[] }
/** `before`: hears what the mod may do before any of it runs. `withoutServer`: only its pages, for a stranger's. */
export async function checkMod(folder: string, pictures: string, { before = () => {}, withoutServer = false, t3 = pinned() }: { readonly before?: (right: string) => void; readonly withoutServer?: boolean; /** For a mod with full access: does it fit this T3 Code? */ readonly t3?: Upstream } = {}): Promise<Checked> {
  const id = path.basename(path.resolve(folder)), problems: string[] = [], looks = new Map<string, string[]>(), notes: string[] = [], taken: string[] = [], done = { problems, warnings: [] as string[], notes, pictures: taken };
  if (!isModId(id)) problems.push(`the folder's name "${id}" may hold only small letters, digits and dashes`);
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(path.join(folder, "mod.json"), "utf8")); }
  catch (error) { problems.push(`mod.json: ${error instanceof Error ? error.message : error}`); return done; }
  const parsed = parseManifest(raw, VERSION);
  if ("problems" in parsed) { problems.push(...parsed.problems.map((problem) => `mod.json: ${problem}`)); return done; }
  const { manifest } = parsed, forge = missingForge(manifest);
  if (forge !== null) problems.push(`mod.json: ${forge}`);
  for (const file of [...Object.values(manifest.places).filter((one) => drawnBy(one) === undefined), ...[manifest.server, manifest.main].filter((one) => one !== undefined)]) if (!fs.existsSync(path.join(folder, file))) problems.push(`mod.json names ${file}, which isn't there`);
  // A link could lead to any file of the user's, and the page would show it to whoever wrote the mod.
  try { checksum(folder); } catch (error) { problems.push(error instanceof Error ? error.message : String(error)); }
  if (problems.length > 0) return done;
  for (const right of describeRights(manifest)) before(right);
  const full = fullManifest(folder);
  if (full) {
    const source = await step(`T3 Code ${t3.tag}`, () => fetchUpstream(t3));
    try {
      const { gone, wrong } = await step("its names in T3 Code", () => fitOf(folder, full, t3));
      problems.push(...gone.map((one) => `it uses ${one}, which T3 Code ${t3.tag} doesn't have`));
      done.warnings.push(...wrong.map((one) => `T3 Code's types: ${one}`));
    } catch (error) { problems.push(error instanceof Error ? error.message : String(error)); }
    notes.push("its script runs only in T3 Code itself. Look at it there", `T3 Code's source for this version, with every name a mod can use: ${path.join(source, "apps/web/src")} and ${path.join(source, "packages/contracts/src/rpc.ts")}`);
    if (problems.length > 0 || (manifest.server === undefined && Object.values(manifest.places).every((file) => drawnBy(file) !== undefined))) return done;
  }

  process.env.PLAYWRIGHT_BROWSERS_PATH = await prepareBrowser();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "check-")), home = new Home(root), stand = await startStand();
  fs.writeFileSync(path.join(root, "config.json"), JSON.stringify({ origins: [stand.url] }));
  // Never the user's own data.
  if (fs.existsSync(path.join(folder, "sample/data"))) fs.cpSync(path.join(folder, "sample/data"), path.join(home.data, id), { recursive: true });
  const copy = path.join(home.own, id), runs = manifest.server !== undefined && !withoutServer;
  fs.cpSync(folder, copy, { recursive: true, verbatimSymlinks: true, filter: (file) => path.basename(file) !== ".git" });
  if (withoutServer) { const { server: _server, ...rest } = raw as Record<string, unknown>; fs.writeFileSync(path.join(copy, "mod.json"), JSON.stringify(rest)); }
  const hub = await startHub(home, { port: 0 });
  hub.mods.hearThreads(THREADS);
  try {
    if (runs) { const failed = await serverStarts(hub, id); if (failed) { problems.push(failed); return done; } }
    const { chromium } = await import("@playwright/test"), browser = await chromium.launch();
    /** What pages told the hub, once each. */
    const said = new Set<string>();
    try {
      fs.mkdirSync(pictures, { recursive: true });
      const pages = Object.entries(manifest.places).filter(([place, file]) => !(SCRIPTS as readonly string[]).includes(place) && drawnBy(file) === undefined) as [Exclude<Place, Script>, string][];
      const allowed = pages.length === 0 ? null : Object.fromEntries(await Promise.all((["light", "dark"] as const).map(async (theme) => [theme, await allowedLooks(browser, THEMES[theme].variables, theme)])));
      await Promise.all([
        ...pages.flatMap(([place, file]) => SIZES[place].flatMap(([size, width, height]) => (["light", "dark"] as const).map(async (theme) => {
          const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme }), name = `${place}, ${size}, ${theme}`;
          page.on("request", (request) => { if (request.url().endsWith("/@error")) said.add((request.postDataJSON() as { message: string }).message); });
          // Also what the page catches: a call that never works is a mistake.
          page.on("response", (response) => { if (/\/@call\//.test(response.url())) void response.text().then((text) => (response.ok() ? (JSON.parse(text) as { error?: string }).error ?? "" : text)).then((error) => { if (!withoutServer && /^(The server part has no|This mod has no)/.test(error)) said.add(error); }).catch(() => {}); });
          await page.goto(stand.url);
          await page.evaluate(([context, answers]) => { Object.assign(window, { context, answers }); }, [{ theme: THEMES[theme], phone: place === "start" || (width < 640 && place === "page"), input: sampleInput(folder), thread: null, opened: place === "line" ? { thread: null, action: false, count: 1 } : null, language: "en" }, answersFor(manifest)] as const);
          await page.evaluate(([src, key]) => (window as any).show(src, key), [modAddress(hub.port, base(hub, id), `@frame?file=${encodeURIComponent(file)}`), home.key()]);
          const frame = page.frameLocator("iframe").frameLocator("iframe");
          const answered = await page.waitForFunction(() => (window as any).heard.some((one: FromMod) => one.t3 === "height"), null, { timeout: 5000 }).then(() => true, () => false);
          if (!answered) { problems.push(`${name}: the page never answered. Does it load <script src="@page.js"></script> first?`); return page.close(); }
          await frame.locator("html").evaluate(atRest);
          const { over, empty } = await frame.locator("html").evaluate((html) => ({ over: html.scrollWidth - html.clientWidth, empty: document.body.innerText.trim() === "" && !document.body.querySelector("img,svg,canvas,input,textarea,button") }));
          for (const refused of await page.evaluate(() => (window as any).refused as string[])) said.add(refused);
          if (over > 1) problems.push(`${name}: ${over} pixels wider than its place`);
          if (empty) problems.push(`${name}: it shows nothing`);
          const file_ = path.join(pictures, `${name.replaceAll(", ", "-")}.png`);
          const height_ = place === "card" || place === "top" ? await page.evaluate(() => (window as any).heard.findLast((one: any) => one.t3 === "height").value as number) : height;
          await page.screenshot({ path: file_, clip: { x: 0, y: 0, width, height: Math.max(40, Math.min(height, height_)) } });
          taken.push(file_);
          for (const warning of await frame.locator("html").evaluate(lookAt)) looks.set(warning, [...(looks.get(warning) ?? []), name]);
          for (const warning of await walk(page, frame, allowed![theme]!)) looks.set(warning, [...(looks.get(warning) ?? []), name]);
          await page.close();
        }))),
        ...SCRIPTS.filter((place) => manifest.places[place] !== undefined).map(async (place) => {
          const page = await browser.newPage();
          await page.goto(stand.url);
          await page.evaluate((value) => { (window as any).threads = value; }, { threads: THREADS, view: {}, language: "en" });
          await page.evaluate(([src, key]) => (window as any).show(src, key), [modAddress(hub.port, base(hub, id), `@list.html?file=${encodeURIComponent(manifest.places[place]!)}&place=${place}`), home.key()]);
          const answer = await page.waitForFunction(() => (window as any).heard.findLast((one: FromMod) => one.t3 === "list"), null, { timeout: 3000 }).then((handle) => handle.jsonValue() as Promise<Extract<FromMod, { t3: "list" }>>, () => null);
          await page.close();
          if (!answer) return void problems.push(`${place}: no answer in 3 seconds, so T3 Code would ${place === "list" ? "take its own list back" : "draw nothing"}`);
          if (answer.error !== undefined) return void problems.push(`${place}: ${answer.error}`);
          const items = (answer.value as { items?: unknown }).items, read = readAnswer(answer.value, new Set(THREADS.map((one) => one.id))), draws = [...read.items.values()].filter((item) => item.html !== undefined).length;
          if (place === "beside") {
            const wrong = (items as { html?: unknown }[]).filter(({ html }) => html != null).length - draws;
            if (wrong > 0) problems.push(`beside: ${wrong} of ${THREADS.length} answers are no text, or longer than 20000 letters`);
            return void notes.push(`beside: with ${THREADS.length} sample threads it draws for ${draws}`);
          }
          if (!Array.isArray(items)) problems.push("list: list() must return a list");
          else if (items.length > read.items.size) problems.push(`list: ${items.length - read.items.size} of ${items.length} answers name no thread it was given, or one twice`);
          notes.push(`list: with ${THREADS.length} sample threads it answers for ${read.items.size}, draws ${draws}, hides ${[...read.items.values()].filter((item) => item.hidden).length}`);
        }),
      ]);
    } finally { await browser.close(); }
    problems.push(...said);
    done.warnings.push(...[...looks].map(([warning, [first]]) => `${first}: ${warning}`));
    const styles = manifest.places.list && path.join(folder, manifest.places.list.replace(/\.js$/, ".css"));
    if (styles && fs.existsSync(styles)) done.warnings.push(...lookAtStyles(fs.readFileSync(styles, "utf8")).map((warning) => `list: ${warning}`));
    if (/[^\p{L}\p{N}-]/u.test(manifest.icon)) done.warnings.push(`mod.json: the character ${manifest.icon} as "icon". Take a name from shared/icons.json, like "inbox"`);
  } finally { await hub.close(); await stand.close(); fs.rmSync(root, { recursive: true, force: true }); }
  taken.sort();
  return done;
}
/** Runs in the mod's page: until nothing in it has changed for a moment, at most 3 seconds. */
const atRest = () => new Promise<void>((resolve) => {
  let timer = setTimeout(resolve, 400);
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(resolve, 400); }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  setTimeout(resolve, 3000);
});
const base = (hub: Hub, id: string) => hub.mods.list().find((one) => one.id === id)!.base;
const sampleInput = (folder: string): unknown => { try { return JSON.parse(fs.readFileSync(path.join(folder, "sample/input.json"), "utf8")); } catch { return null; } };
/** The same refusals as in T3 Code. */
const answersFor = ({ uses }: Manifest) => ({
  "threads.list": uses.includes("threads") ? { value: THREADS } : { error: '"threads.list" needs "threads" in the "uses" of mod.json' },
  "threads.open": uses.includes("open-thread") ? { value: null } : { error: '"threads.open" needs "open-thread" in the "uses" of mod.json' },
  "threads.send": uses.includes("send-messages") ? { value: null } : { error: '"threads.send" needs "send-messages" in the "uses" of mod.json' },
  usage: uses.includes("usage") ? { value: USAGE } : { error: '"usage" needs "usage" in the "uses" of mod.json' },
  openLink: uses.includes("open-link") ? { value: null } : { error: '"openLink" needs "open-link" in the "uses" of mod.json' },
  open: { value: null }, status: { value: null },
});
/** The hub may start it a second time: macOS reports the copied files a little late. */
async function serverStarts(hub: Hub, id: string): Promise<string | null> {
  const late = new Promise<string>((resolve) => setTimeout(() => resolve("The server part didn't start in 5 seconds"), 5000).unref());
  for (;;) {
    const part = hub.mods.server(id)!, failed = await Promise.race([part.started().then(() => null, (error: Error) => error.message), late]);
    if (part === hub.mods.server(id)) return failed;
  }
}
