/** What the file for a drawing beside the answer can count on while plugin.json says "api": 1. */
import { expect, test, thread } from "../support/stand.ts";

const MANIFEST = JSON.stringify({ api: 1, title: "Beside", icon: "1", version: "1", places: { beside: "beside.js" }, server: "server.js" });
test("it gets each open thread, the language and its own data, and may say nothing", async ({ desk, stand }) => {
  desk.write("beside", "server.js", `export default ({ send }) => { send("word", "hello"); };`);
  desk.write("beside", "beside.js", `let word = ""; t3.on("word", (value) => { word = value; t3.refresh(); });
    export default { beside: ({ title, status }) => (title === "Two" ? null : [title, status, t3.language, word].join(" ")) };`);
  desk.write("beside", "plugin.json", MANIFEST);
  await expect.poll(() => desk.plugin("beside")).toBeTruthy();
  await stand.list("beside", "beside.js", [thread("One", { status: "working" }), thread("Two")], {}, "beside");
  await expect.poll(async () => (await stand.heard()).at(-1)).toEqual({ t3: "list", value: { items: [{ id: "e:One", html: "One working en hello" }, { id: "e:Two", html: null }] } });
  await stand.tell({ t3: "threads", value: { threads: [thread("One")], view: {}, language: "de" } });
  await expect.poll(async () => JSON.stringify((await stand.heard()).at(-1))).toContain("One idle de hello");
});
test("a file without it says so", async ({ desk, stand }) => {
  desk.write("beside", "beside.js", "export default { list: () => [] };");
  desk.write("beside", "plugin.json", JSON.stringify({ ...JSON.parse(MANIFEST), server: undefined }));
  await expect.poll(() => desk.plugin("beside")).toBeTruthy();
  await stand.list("beside", "beside.js", [thread("One")], {}, "beside");
  await expect.poll(async () => ((await stand.heard()).find((one) => one.t3 === "list") as { error?: string } | undefined)?.error).toMatch(/must export default \{ beside\(thread\) \}/);
});
