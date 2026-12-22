/** What a list file can count on while plugin.json says "api": 1. */
import { expect, test, thread } from "../support/stand.ts";

const MANIFEST = JSON.stringify({ api: 1, title: "List", icon: "1", version: "1", places: { list: "threads.js" }, server: "server.js" });
const SERVER = `export default ({ send }) => { send("word", "hello"); return { shout: (word) => word.toUpperCase() }; };`;

test("a menu and a row follow T3 Code's language", async ({ desk, stand }) => {
  desk.write("list", "threads.js", `export default { get controls() { return [{ id: "show", label: t3.language, options: { all: "All" } }]; }, list: ([one]) => [{ id: one.id, html: t3.language }] };`);
  desk.write("list", "plugin.json", JSON.stringify({ ...JSON.parse(MANIFEST), server: undefined }));
  await expect.poll(() => desk.plugin("list")).toBeTruthy();
  await stand.list("list", "threads.js", [thread("One")]);
  const last = async () => JSON.stringify((await stand.heard()).at(-1));
  await expect.poll(last).toMatch(/"label":"en".*"html":"en"/);
  await stand.tell({ t3: "threads", value: { threads: [thread("One")], view: {}, language: "de" } });
  await expect.poll(last).toMatch(/"label":"de".*"html":"de"/);
});

test("list gets threads and view, and its own data asks again", async ({ desk, stand }) => {
  desk.write("list", "server.js", SERVER);
  desk.write("list", "threads.js", `let word = ""; export default { controls: [{ id: "show", label: "Show", options: { all: "All" } }], list: (threads, view) => threads.map(({ id, title, status }) => ({ id, html: [title, status, view.show, word].join(" ") })) };
    t3.on("word", async (value) => { word = await t3.call("shout", value); t3.refresh(); });`);
  desk.write("list", "plugin.json", MANIFEST);
  await expect.poll(() => desk.plugin("list")).toBeTruthy();
  await stand.list("list", "threads.js", [thread("One", { status: "working" })], { show: "all" });
  await expect.poll(async () => (await stand.heard()).at(-1)).toEqual({ t3: "list", value: { controls: [{ id: "show", label: "Show", options: { all: "All" } }], items: [{ id: "e:One", html: "One working all HELLO" }] } });
  await stand.tell({ t3: "threads", value: { threads: [thread("Two")], view: { show: "none" }, language: "en" } });
  await expect.poll(async () => JSON.stringify((await stand.heard()).at(-1))).toContain("Two idle none HELLO");
});

for (const [name, code, message] of [
  ["throws", `export default { list() { throw new Error("boom"); } };`, /boom/],
  ["isn't code", "this is not code", /SyntaxError/],
  ["has no list", "export default {};", /must export default \{ list/],
] as const)
  test(`a file that ${name} says so`, async ({ desk, stand }) => {
    desk.write("list", "server.js", SERVER);
    desk.write("list", "threads.js", code);
    desk.write("list", "plugin.json", MANIFEST);
    await expect.poll(() => desk.plugin("list")).toBeTruthy();
    await stand.list("list", "threads.js", [thread("One")]);
    await expect.poll(async () => ((await stand.heard()).find((one) => one.t3 === "list") as { error?: string } | undefined)?.error).toMatch(message);
  });

test("the families sample keeps a folded thread that waits for the user in sight", async ({ desk, stand }) => {
  desk.add("families").data("families", "families.json", { A: { lead: "Lead", members: ["Done", "Asks"] } });
  await expect.poll(() => desk.plugin("families")).toBeTruthy();
  await stand.list("families", "threads.js", [thread("Done"), thread("Lead"), thread("Asks", { status: "waiting-for-you" }), thread("Else")], { "closed:A": true });
  await expect.poll(async () => {
    const last = (await stand.heard()).at(-1) as { value?: { items: { id: string; under?: string; hidden?: boolean }[] } };
    return last?.value?.items.map(({ id, under, hidden }) => `${id}${under ? ` under ${under}` : ""}${hidden ? " hidden" : ""}`);
  }).toEqual(["e:Lead", "e:Done under e:Lead hidden", "e:Asks under e:Lead", "e:Else"]);
});
