/** The command plugin writers rely on: it passes what is good and names each mistake. */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { checkPlugin } from "../../cli/plugin-check.ts";
import { ROOT } from "../../cli/run.ts";

const pictures = () => test.info().outputPath("pictures");

for (const sample of ["plugins/inbox", "plugins/plan", "plugins/families", "plugins/openbot", "plugins/branches", "templates/plugin"])
  test(`${sample} is good, in every place and size`, async () => {
    const { problems, pictures: taken } = await checkPlugin(path.join(ROOT, sample), pictures());
    expect(problems).toEqual([]);
    expect(taken.length).toBe({ "plugins/inbox": 12, "plugins/plan": 8, "plugins/families": 0, "plugins/openbot": 12, "plugins/branches": 8, "templates/plugin": 12 }[sample]);
  });

const LIST = { places: { list: "list.js" } };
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
  ["a list that hangs", LIST, { "list.js": "export default { list() { for (;;); } }" }, /no answer in 3 seconds/],
] as const)
  test(`it names ${what}`, async () => {
    const plugin = test.info().outputPath("plugin");
    fs.mkdirSync(plugin);
    for (const [file, text] of Object.entries({ "plugin.json": JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, ...more }), ...files })) fs.writeFileSync(path.join(plugin, file), text);
    expect((await checkPlugin(plugin, pictures())).problems.join("\n")).toMatch(problem);
  });

test("a server part that follows the threads gets sample ones", async () => {
  const plugin = test.info().outputPath("plugin");
  fs.mkdirSync(plugin);
  fs.writeFileSync(path.join(plugin, "plugin.json"), JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, server: "server.js", uses: ["threads"] }));
  fs.writeFileSync(path.join(plugin, "index.html"), `<script src="@page.js"></script><p id="out"></p><script type="module">t3.on("titles", (titles) => { out.textContent = titles; if (!titles.includes("Plan the release")) throw new Error("no threads"); });</script>`);
  fs.writeFileSync(path.join(plugin, "server.js"), `export default ({ threads, send }) => { threads((list) => send("titles", list.map((thread) => thread.title).join())); };`);
  // Without threads the page would stay empty, which is a problem of its own.
  expect((await checkPlugin(plugin, pictures())).problems).toEqual([]);
});

test("it runs nothing and shows nothing of a plugin with a link in it", async () => {
  const plugin = test.info().outputPath("plugin"), secret = test.info().outputPath("secret"), ran = test.info().outputPath("ran");
  fs.mkdirSync(plugin);
  fs.writeFileSync(secret, "the user's own");
  fs.symlinkSync(secret, path.join(plugin, "note.txt"));
  fs.writeFileSync(path.join(plugin, "plugin.json"), JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, server: "server.js" }));
  fs.writeFileSync(path.join(plugin, "index.html"), `<script src="@page.js"></script><p>hello</p>`);
  fs.writeFileSync(path.join(plugin, "server.js"), `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(ran)}, ""); export default () => {};`);
  const { problems, pictures: taken } = await checkPlugin(plugin, pictures());
  expect(problems).toEqual(["note.txt is not an ordinary file. A plugin may hold no links"]);
  expect(taken).toEqual([]);
  expect(fs.existsSync(ran)).toBe(false);
});
