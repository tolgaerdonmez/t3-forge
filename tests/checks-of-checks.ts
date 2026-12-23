/**
 * Do the checks notice when T3 Code changes? Changes copies of its code the way an update might and shows which check says no.
 * Run it by hand after changing the checks: node tests/checks-of-checks.ts [number…]
 */
import fs from "node:fs";
import path from "node:path";
import { build, checkContract, Drift } from "../cli/build.ts";
import { inBrowser, prepareBrowser, Red } from "../cli/checks.ts";
import { pageFor } from "../cli/pages.ts";
import { CACHE, requireNode, run } from "../cli/run.ts";
import { checkoutOf, fetchUpstream, pinned } from "../cli/upstream.ts";
import { desktopApp } from "./support/desktop/app.ts";

requireNode();
const WEB = "apps/web/src", LISTS = "packages/client-runtime/src/state", ROW = `${WEB}/components/sidebar/SidebarThreadRow.tsx`, SIDEBAR = `${WEB}/components/Sidebar.tsx`;
class Copy {
  readonly root: string;
  constructor(root: string) { this.root = root; }
  swap(file: string, from: RegExp, to: string) {
    const target = path.join(this.root, file), before = fs.readFileSync(target, "utf8"), after = before.replace(from, to);
    if (after === before) throw new Error(`T3 Code changed: ${from} isn't in ${file} any more. Bring this list up to date`);
    fs.writeFileSync(target, after);
  }
  everywhere(from: string, to: string) {
    for (const file of fs.readdirSync(path.join(this.root, WEB), { recursive: true, encoding: "utf8" })) {
      const target = path.join(this.root, WEB, file);
      if (/\.(tsx?|css)$/.test(file) && fs.readFileSync(target, "utf8").includes(from)) fs.writeFileSync(target, fs.readFileSync(target, "utf8").replaceAll(from, to));
    }
  }
}
const CHANGES: readonly { readonly what: string; readonly harmless?: true; readonly make: (t3: Copy) => void }[] = [
  { what: "the thread row gets another name", make: (t3) => { for (const file of [ROW, `${WEB}/components/settings/SidebarRowLayoutRow.tsx`]) t3.swap(file, /\bSidebarThreadRow\b(?!\.|")/g, "SidebarThreadLine"); } },
  { what: "a click passes its values in another order", make: (t3) => { t3.swap(ROW, /onThreadClick: \(event: ReactMouseEvent, threadRef: ScopedThreadRef\)/, "onThreadClick: (threadRef: ScopedThreadRef, event: ReactMouseEvent)"); t3.swap(ROW, /onThreadClick\(event, threadRef\)/, "onThreadClick(threadRef, event)"); } },
  { what: "the thread list gets a new section", make: (t3) => t3.swap(`${LISTS}/threadList.ts`, /(readonly activeThreads: readonly T\[\];)/, "$1\n  readonly waitingThreads?: readonly T[];") },
  { what: "threads get a new status", make: (t3) => t3.swap(`${LISTS}/threadStatus.ts`, / {2}\| "ready";/, '  | "paused"\n  | "ready";') },
  { what: "the file of the list function moves", make: ({ root }) => { fs.renameSync(path.join(root, LISTS, "threadList.ts"), path.join(root, LISTS, "threadPartition.ts")); fs.writeFileSync(path.join(root, LISTS, "threadList.ts"), 'export * from "./threadPartition.ts";\n'); } },
  { what: "notices above the writing box are drawn elsewhere", make: (t3) => t3.swap(`${WEB}/components/chat/ChatComposer.tsx`, /<ComposerBannerStack items=\{shelfItems\} \/>/, "{shelfItems.map((item) => <div key={item.id}>{item.title}</div>)}") },
  { what: "code blocks name their language differently", make: (t3) => t3.swap(`${WEB}/components/ChatMarkdown.tsx`, /(<MarkdownCodeBlock\s+code=\{[\w.]+\}\s+language=)\{language\}/g, "$1{`lang-${language}`}") },
  { what: "the sidebar drops our signal", make: (t3) => t3.swap(SIDEBAR, /const delegatedUnderParent = useDelegatedUnderParent\(\);/, "const delegatedUnderParent = EMPTY_REORDERABLE_KEYS;") },
  { what: "the search field no longer counts the searches before", make: (t3) => t3.swap(SIDEBAR, /searchResultCount=\{searchResultKeys\.length\}/, "searchResultCount={showRecentSearches ? 0 : searchResultKeys.length}") },
  { what: "the color behind what is above the writing box gets another name", make: (t3) => t3.everywhere("chat-composer-attached-surface", "chat-composer-shelf-surface") },
  { what: "the right panel remembers something new about a thread", make: (t3) => t3.swap(`${WEB}/rightPanelStore.ts`, /(  maximized\?: true;\n)/, "$1  pinnedSurfaceId?: string;\n") },
  { what: "a tab hands its icon over in another way", make: (t3) => t3.swap(`${WEB}/components/RightPanelTabs.tsx`, /(<PanelTabCloseButton label=\{gt`Close \$\{\{ title \}\}`\} onClick=\{\(\) => onClose\(surface\)\}>)([\s\S]*?)(<\/PanelTabCloseButton>)/, "$1<span>$2</span>$3") },
  { what: "T3 Code saves its tabs without asking what to leave out", make: (t3) => t3.swap(`${WEB}/rightPanelStore.ts`, /useRightPanelStore\.subscribe\(\(next, previous\) => \{/, 'useRightPanelStore.subscribe((next) => localStorage.setItem("panels-again", JSON.stringify(next.byThreadKey)));\n$&') },
  { what: "a new title is saved with its values in another order", make: (t3) => { t3.swap(ROW, /onCommitRename: \(threadRef: ScopedThreadRef, title: string\)/, "onCommitRename: (title: string, threadRef: ScopedThreadRef)"); t3.swap(ROW, /onCommitRename\(threadRef, renamingTitle\)/, "onCommitRename(renamingTitle, threadRef)"); } },
  { what: "small buttons get higher", make: (t3) => t3.swap(`${WEB}/components/ui/button.tsx`, /sm: "h-8 gap-1\.5 px-\[calc\(--spacing\(2\.5\)-1px\)\] sm:h-7"/, 'sm: "h-9 gap-1.5 px-[calc(--spacing(2.5)-1px)] sm:h-8"') },
  { what: "borders get darker", make: (t3) => t3.swap(`${WEB}/index.css`, /--border: var\(--color-zinc-200\);\n  --input/, "--border: var(--color-zinc-300);\n  --input") },
  { what: "the color of quiet text gets another name", make: (t3) => t3.everywhere("--contrast-muted-foreground", "--contrast-quiet-foreground") },
  { what: "answers are drawn by another component", make: (t3) => { t3.swap(`${WEB}/components/chat/MessagesTimeline.tsx`, /<AssistantTimelineRow row=\{row\} \/>/, "<AnswerRow row={row} />"); t3.swap(`${WEB}/components/chat/MessagesTimeline.tsx`, /  AssistantTimelineRow,\n/, ""); t3.swap(`${WEB}/components/chat/MessagesTimeline.tsx`, /import \{ V2EventTimelineRow \}/, 'import { AnswerRow } from "./AnswerRow";\nimport { V2EventTimelineRow }'); fs.writeFileSync(path.join(t3.root, WEB, "components/chat/AnswerRow.tsx"), 'import type { ComponentProps } from "react";\nimport { AssistantTimelineRow } from "./TimelineAssistantRows";\nexport function AnswerRow(props: ComponentProps<typeof AssistantTimelineRow>) { return <div style={{ paddingInlineStart: 8 }}><AssistantTimelineRow {...props} /></div>; }\n'); } },
  { what: "the line that says an agent works moves elsewhere", make: (t3) => { t3.swap(`${WEB}/components/chat/MessagesTimeline.tsx`, /\{row\.kind === "working" \? <WorkingTimelineRow row=\{row\} \/> : null\}/, "{row.kind === \"working\" ? <div>Working</div> : null}"); } },
  { what: "the lines of a chat lose the name our room hangs on", make: (t3) => t3.everywhere("data-timeline-root", "data-timeline-lane") },
  { what: "a chat gets its thread by another name", make: (t3) => { t3.swap(`${WEB}/components/chat/ThreadTimeline.tsx`, /threadDetailRef: ScopedThreadRef \| null;/, "detailRef: ScopedThreadRef | null;"); t3.swap(`${WEB}/components/chat/ThreadTimeline.tsx`, /  threadDetailRef,\n/, "  detailRef: threadDetailRef,\n"); t3.swap(`${WEB}/components/ChatView.tsx`, /threadDetailRef=\{routeThreadDetailRef\}/, "detailRef={routeThreadDetailRef}"); } },
  { what: "a text in the settings changes", harmless: true, make: (t3) => t3.swap(`${WEB}/components/settings/SidebarRowLayoutRow.tsx`, /$/, "\n// Another line.\n") },
];

/** At most `size` at a time. */
function lane(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (free > 0) free--; else await new Promise<void>((resolve) => waiting.push(resolve));
    try { return await work(); } finally { const next = waiting.shift(); if (next) next(); else free++; }
  };
}
// One test server at a time, so it is the browser that sets the pace.
const copies = lane(3), contracts = lane(3), builds = lane(2), browsers = lane(1);

const upstream = pinned(), clean = await fetchUpstream(upstream), folder = path.join(CACHE, "changed"), started = performance.now();
await prepareBrowser();
const plain = await pageFor(upstream.commit, { plain: true }), desktop = JSON.stringify(await desktopApp(clean));
fs.rmSync(folder, { recursive: true, force: true });

/** T3 Code's own files, of the apps nobody here builds only package.json. What it depends on is 2 GB and stays where it is. */
async function copyOf(root: string) {
  const modules = path.join(root, "node_modules"), others = ["desktop", "marketing", "mobile", "mobile-nitro"].map((app) => path.join(clean, "apps", app));
  // A folder of links, not a link: Tailwind skips the folder but would read all that is behind a link.
  await fs.promises.mkdir(modules, { recursive: true });
  for (const name of fs.readdirSync(path.join(clean, "node_modules"))) fs.symlinkSync(path.join(clean, "node_modules", name), path.join(modules, name));
  for (const name of fs.readdirSync(clean))
    if (name !== ".git" && name !== "node_modules") await fs.promises.cp(path.join(clean, name), path.join(root, name), { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE, filter: (file) => !others.includes(path.dirname(file)) || path.basename(file) === "package.json" });
  await run("git", ["init", "--quiet", root]);
}

async function noticed(make: (t3: Copy) => void, index: number): Promise<string | null> {
  const root = path.join(folder, String(index)), page = `${root}-page`;
  await copies(() => copyOf(root));
  make(new Copy(root));
  const says = (check: string, points: readonly string[] = []) => `${check}${points.length > 0 ? `, at ${points.join(" and ")}` : ""}`;
  try { await contracts(() => checkContract(root)); } catch (error) { if (error instanceof Drift) return says("contract", error.points); throw error; }
  try { await builds(() => build(root, page)); } catch (error) { if (error instanceof Drift) return says("build", error.points); throw error; }
  try { await browsers(() => inBrowser(["behaviour", "looks"], { CHECK_DESKTOP_APP: desktop, CHECK_T3: checkoutOf(upstream.commit), CHECK_PARTS: root, CHECK_OURS: page, CHECK_PLAIN: plain }, ["-x"])); }
  catch (error) { if (error instanceof Red && error.failures[0]) return `${error.failures[0].group}, "${error.failures[0].name}"`; throw error; }
  return null;
}

const chosen = process.argv.slice(2).map(Number);
const results = await Promise.all(CHANGES.map(async ({ what, harmless, make }, index) => {
  if (chosen.length > 0 && !chosen.includes(index)) return true;
  const by = await noticed(make, index).catch((error) => { console.log(`${index} ${what}\n      ERROR ${error instanceof Error ? error.message.slice(0, 1500) : error}`); return undefined; });
  if (by === undefined) return false;
  const right = (by === null) === (harmless === true);
  console.log(`${right ? "ok   " : "FAIL "} ${index} ${what}: ${by === null ? "nobody says no" : `noticed by ${by}`}`);
  return right;
}));
fs.rmSync(folder, { recursive: true, force: true });
console.log(`${results.every(Boolean) ? "the checks notice what they should" : "a check has a gap"} (${((performance.now() - started) / 1000).toFixed(0)} s)`);
process.exitCode = results.every(Boolean) ? 0 : 1;
