/** The command mod writers rely on: it passes what is good and names each mistake. */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { checkPublic } from "../../.github/scripts/public-mods.ts";
import { checkMod } from "../../cli/mod-check.ts";
import { ROOT } from "../../cli/run.ts";

const pictures = () => test.info().outputPath("pictures");

for (const sample of ["mods/inbox", "mods/plan", "mods/families", "templates/mod"])
  test(`${sample} is good, in every place and size`, async () => {
    const { problems, warnings, pictures: taken } = await checkMod(path.join(ROOT, sample), pictures());
    expect(problems).toEqual([]);
    // What others copy from looks like T3 Code.
    expect(warnings).toEqual([]);
    expect(taken.length).toBe({ "mods/inbox": 16, "mods/plan": 8, "mods/families": 0, "templates/mod": 12 }[sample]);
  });

const LIST = { places: { list: "list.js" } }, BESIDE = { places: { beside: "beside.js" } };
for (const [what, more, files, problem] of [
  ["a file that isn't there", {}, {}, /names index\.html, which isn't there/],
  ["a page without @page.js", {}, { "index.html": "<p>hello" }, /never answered. Does it load <script src="@page\.js">/],
  ["a mistake in a page", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script>missing()</script>` }, /missing is not defined \(index\.html:1\)/],
  ["a page that is too wide", {}, { "index.html": `<script src="@page.js"></script><p style="width: 500px">wide</p>` }, /panel, narrow, dark: \d+ pixels wider/],
  ["an empty page", {}, { "index.html": `<script src="@page.js"></script>` }, /shows nothing/],
  ["a call that isn't in uses", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script>t3.threads.list()</script>` }, /needs "threads" in the "uses"/],
  ["how to see a mistake the browser hides", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script src="code.js"></script>`, "code.js": "missing()" }, /Load it with <script type="module"/],
  ["a refused call that the page catches", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script>t3.threads.list().catch(() => {})</script>` }, /needs "threads" in the "uses"/],
  ["a function that isn't there, also when the page catches it", { server: "server.js" }, { "index.html": `<script src="@page.js"></script><p>hello</p><script>t3.call("nothing").catch(() => {})</script>`, "server.js": "export default () => ({})" }, /The server part has no "nothing"/],
  ["a server part that stops", { server: "server.js" }, { "index.html": `<script src="@page.js"></script><p>hello`, "server.js": "\n\nthrow new TypeError('no')" }, /server part stopped: TypeError: no \(server\.js:3\)/],
  ["a list that throws", LIST, { "list.js": "export default { list() { throw new Error('boom') } }" }, /list: Error: boom/],
  ["a list with made-up threads", LIST, { "list.js": "export default { list: () => [{ id: 'nobody' }] }" }, /1 of 1 answers name no thread/],
  ["a drawing that throws", BESIDE, { "beside.js": "export default { beside() { throw new Error('boom') } }" }, /beside: Error: boom/],
  ["a drawing that is no text", BESIDE, { "beside.js": "export default { beside: () => ({}) }" }, /beside: 5 of 5 answers are no text/],
  ["a list that hangs", LIST, { "list.js": "export default { list() { for (;;); } }" }, /no answer in 3 seconds/],
] as const)
  test(`it names ${what}`, async () => {
    const mod = test.info().outputPath("mod");
    fs.mkdirSync(mod);
    for (const [file, text] of Object.entries({ "mod.json": JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, ...more }), ...files })) fs.writeFileSync(path.join(mod, file), text);
    expect((await checkMod(mod, pictures())).problems.join("\n")).toMatch(problem);
  });

test("a server part that follows the threads gets sample ones", async () => {
  const mod = test.info().outputPath("mod");
  fs.mkdirSync(mod);
  fs.writeFileSync(path.join(mod, "mod.json"), JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
  fs.writeFileSync(path.join(mod, "index.html"), `<script src="@page.js"></script><p id="out"></p><script type="module">t3.on("titles", (titles) => { out.textContent = titles; if (!titles.includes("Plan the release")) throw new Error("no threads"); });</script>`);
  fs.writeFileSync(path.join(mod, "server.js"), `export default ({ threads, send }) => { threads((list) => send("titles", list.map((thread) => thread.title).join())); };`);
  // Without threads the page would stay empty, which is a problem of its own.
  expect((await checkMod(mod, pictures())).problems).toEqual([]);
});

const page = (body: string, css = "") => ({ "index.html": `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><style>${css}</style>${body}` });
for (const [what, files, warning] of [
  // The two a reader found, as they were.
  ["a ring around the whole page", page(`<main tabindex="-1"><button>A</button></main>`, "main:focus-visible { box-shadow: var(--focus) }"), /a ring around a whole box.*\(<main>\)/],
  ["a chosen row that touches the next", page(`<ul style="margin: 0; padding: 0; list-style: none"><li><button class="row" aria-current="true">One</button></li><li><button class="row">Two</button></li></ul>`), /run together: 0px between them, T3 Code has 4/],
  ["a color of its own under the pointer", page(`<button class="ghost">A</button>`, "button:hover { background: var(--info) }"), /under the pointer it takes a color .*<button class="ghost"> A/],
  ["nothing under the pointer", page(`<button class="ghost">A</button>`, "button.ghost:hover { background: none; color: var(--muted-foreground) }"), /nothing changes under the pointer/],
  ["a color of its own for what is chosen", page(`<button class="row" aria-current="true">A</button>`, "[aria-current] { background: color-mix(in srgb, var(--primary) 14%, transparent) !important }"), /what is chosen has a color/],
  ["a ring of its own", page(`<button>A</button>`, "button:focus-visible { box-shadow: 0 0 0 5px var(--ring) }"), /a focus ring of its own/],
  ["a corner between T3 Code's", page(`<button style="border-radius: 3px">A</button>`), /a corner of 3px/],
  ["an arrow on a button", page(`<button style="cursor: default">A</button>`), /the pointer stays "default"/],
  ["a scroll bar of its own", page(`<div style="height: 40px; overflow: auto; scrollbar-width: thin"><p style="height: 90px">A</p></div>`), /a scroll bar of its own/],
  ["a fixed color", page(`<p class="a">hello</p>`, ".a { color: #ff0000 }"), /a fixed color, color: rgb\(255, 0, 0\).*\(\.a\)/],
  ["a font of its own", page(`<p>hello</p>`, "p { font-family: Georgia }"), /a font of its own: Georgia/],
  ["text between the sizes", page(`<p style="font-size: 13px">hello</p>`), /text of 13px/],
  ["a target that is too small", page(`<button style="width: 14px; height: 14px; padding: 0" aria-label="Close"></button>`), /a target of 14×14px/],
  ["a character as an icon", page(`<button>✕</button>`), /the character ✕ as an icon/],
  ["a focus nobody sees", page(`<button>Go</button>`, "button:focus-visible { box-shadow: none; outline: none }"), /nobody sees the focus \(<button> “Go”/],
  ["a fixed color in a list", { "mod.json": JSON.stringify({ api: 1, title: "One", icon: "list", version: "1", places: { list: "list.js" } }), "list.js": "export default { list: () => [] }", "list.css": ".row { background: #fff; font-size: 12.5px }" }, /list: a fixed color, background: #fff[\s\S]*text of 12\.5px/],
] as const)
  test(`it warns about ${what}, and only about that`, async () => {
    const mod = test.info().outputPath("mod");
    fs.mkdirSync(mod);
    for (const [file, text] of Object.entries({ "mod.json": JSON.stringify({ api: 1, title: "One", icon: "inbox", version: "1", places: { panel: "index.html" } }), ...files })) fs.writeFileSync(path.join(mod, file), text);
    const { problems, warnings } = await checkMod(mod, pictures());
    expect(problems).toEqual([]);
    expect(warnings.join("\n")).toMatch(warning);
    expect(warnings.length).toBe(what.endsWith("in a list") ? 2 : 1);
  });

test("it runs nothing and shows nothing of a mod with a link in it", async () => {
  const mod = test.info().outputPath("mod"), secret = test.info().outputPath("secret"), ran = test.info().outputPath("ran");
  fs.mkdirSync(mod);
  fs.writeFileSync(secret, "the user's own");
  fs.symlinkSync(secret, path.join(mod, "note.txt"));
  fs.writeFileSync(path.join(mod, "mod.json"), JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, server: "server.js" }));
  fs.writeFileSync(path.join(mod, "index.html"), `<script src="@page.js"></script><p>hello</p>`);
  fs.writeFileSync(path.join(mod, "server.js"), `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(ran)}, ""); export default () => {};`);
  const { problems, pictures: taken } = await checkMod(mod, pictures());
  expect(problems).toEqual(["note.txt is not an ordinary file. A mod may hold no links"]);
  expect(taken).toEqual([]);
  expect(fs.existsSync(ran)).toBe(false);
});

test("a stranger's published mod is opened without its server part", async () => {
  const mark = test.info().outputPath("ran"), root = test.info().outputPath("repo"), put = (name: string, body: string) => {
    fs.mkdirSync(path.join(root, name), { recursive: true });
    fs.writeFileSync(path.join(root, name, "mod.json"), JSON.stringify({ api: 1, title: name, icon: "x", version: "1", places: { panel: "index.html" }, server: "server.js" }));
    fs.writeFileSync(path.join(root, name, "server.js"), `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(mark)}, ""); export default () => {};`);
    fs.writeFileSync(path.join(root, name, "index.html"), `<!doctype html><link rel="stylesheet" href="@base.css"><script src="@page.js"></script><p>hello</p><script>t3.call("read").catch(() => {});${body}</script>`);
  };
  put("good", ""); put("bad", "missing()");
  const wrong = await checkPublic([{ address: root, folder: "good" }, { address: root, folder: "bad" }, { address: root, folder: "none" }]);
  expect([...wrong.keys()]).toEqual([`${root}, bad`, `${root}, none`]);
  expect(wrong.get(`${root}, bad`)!.join()).toContain("missing is not defined");
  expect(fs.existsSync(mark)).toBe(false);
});
