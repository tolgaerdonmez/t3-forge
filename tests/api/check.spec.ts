/** The command plugin writers rely on: it passes what is good and names each mistake. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { checkPlugin } from "../../cli/plugin-check.ts";
import { ROOT } from "../../cli/run.ts";

const folder = (name: string) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "plugin-")), name);
const pictures = () => test.info().outputPath("pictures");

for (const sample of ["plugins/inbox", "plugins/plan", "plugins/families", "templates/plugin"])
  test(`${sample} is good, in every place and size`, async () => {
    const { problems, pictures: taken } = await checkPlugin(path.join(ROOT, sample), pictures());
    expect(problems).toEqual([]);
    expect(taken.length).toBe({ "plugins/inbox": 10, "plugins/plan": 6, "plugins/families": 0, "templates/plugin": 10 }[sample]);
  });

const LIST = { places: { list: "list.js" } };
for (const [what, more, files, problem] of [
  ["a file that isn't there", {}, {}, /names index\.html, which isn't there/],
  ["a page without @page.js", {}, { "index.html": "<p>hello" }, /never answered. Does it load <script src="@page\.js">/],
  ["a mistake in a page", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script>missing()</script>` }, /missing is not defined \(index\.html:1\)/],
  ["a page that is too wide", {}, { "index.html": `<script src="@page.js"></script><p style="width: 500px">wide</p>` }, /panel, wide, dark: \d+ pixels wider/],
  ["an empty page", {}, { "index.html": `<script src="@page.js"></script>` }, /shows nothing/],
  ["a call that isn't in uses", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script>t3.threads.list()</script>` }, /needs "threads" in the "uses"/],
  ["how to see a mistake the browser hides", {}, { "index.html": `<script src="@page.js"></script><p>hello</p><script src="code.js"></script>`, "code.js": "missing()" }, /Load it with <script type="module"/],
  ["a server part that stops", { server: "server.js" }, { "index.html": `<script src="@page.js"></script><p>hello`, "server.js": "throw new TypeError('no')" }, /server part stopped: TypeError: no/],
  ["a list that throws", LIST, { "list.js": "export default { list() { throw new Error('boom') } }" }, /list: Error: boom/],
  ["a list with made-up threads", LIST, { "list.js": "export default { list: () => [{ id: 'nobody' }] }" }, /1 of 1 answers name no thread/],
  ["a list that hangs", LIST, { "list.js": "export default { list() { for (;;); } }" }, /no answer in 3 seconds/],
] as const)
  test(`it names ${what}`, async () => {
    const plugin = folder("plugin");
    fs.mkdirSync(plugin);
    for (const [file, text] of Object.entries({ "plugin.json": JSON.stringify({ api: 1, title: "One", icon: "1", version: "1", places: { panel: "index.html" }, ...more }), ...files })) fs.writeFileSync(path.join(plugin, file), text);
    expect((await checkPlugin(plugin, pictures())).problems.join("\n")).toMatch(problem);
  });
