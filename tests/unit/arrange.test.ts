import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, NO_ANSWER, readAnswer, type Sections } from "../../host/list/arrange.ts";

const thread = (id: string, group: string | null = null) => ({ environmentId: "e", id, group });
type Thread = ReturnType<typeof thread>;
const list = (sections: Partial<Record<keyof Sections<Thread>, Thread[]>>): Sections<Thread> => ({ pinnedThreads: [], activeThreads: [], workingThreads: [], snoozedThreads: [], settledThreads: [], ...sections });
const ids = (threads: readonly Thread[]) => threads.map(({ id }) => id).join(" ");
const answer = (items: unknown[], known = "abcdefgh") => readAnswer({ items }, new Set([...known].map((id) => `e:${id}`)));
const item = (id: string, more: object = {}) => ({ id: `e:${id}`, ...more });
const plain = <T>(threads: readonly T[]) => threads;

test("no answer changes nothing, not even the object", () => {
  const own = list({ activeThreads: [thread("a")] });
  assert.equal(arrange(own, NO_ANSWER, plain), own);
});
test("threads the plugin leaves out stay, new ones first", () => {
  const own = list({ activeThreads: ["a", "b", "c"].map((id) => thread(id)) });
  assert.equal(ids(arrange(own, answer([item("c"), item("a")]), plain).activeThreads), "b c a");
});
test("members follow their lead into its section, in the plugin's order", () => {
  const own = list({ pinnedThreads: [thread("a")], activeThreads: [thread("b"), thread("c"), thread("d")] });
  const next = arrange(own, answer([item("a"), item("d", { under: "e:a" }), item("b", { under: "e:a" })]), plain);
  assert.equal(ids(next.pinnedThreads), "a d b");
  assert.equal(ids(next.activeThreads), "c");
});
test("a thread under a hidden, unknown or circular one stands on its own and never gets lost", () => {
  const own = list({ activeThreads: ["a", "b", "c", "d", "f"].map((id) => thread(id)) });
  const given = answer([item("a", { hidden: true }), item("b", { under: "e:a" }), item("c", { under: "e:d" }), item("d", { under: "e:c" }), item("f", { under: "e:zz" })]);
  assert.deepEqual(ids(arrange(own, given, plain).activeThreads).split(" ").toSorted(), ["b", "c", "d", "f"]);
  assert.equal(given.depth.get("e:b"), 0);
  assert.equal(given.depth.get("e:f"), 0);
});
test("a family leaves T3 Code's group, everyone else keeps it", () => {
  const own = list({ activeThreads: [thread("a", "g"), thread("b", "g"), thread("c", "g")] });
  const next = arrange(own, answer([item("a"), item("b", { under: "e:a" })]), plain);
  assert.deepEqual(next.activeThreads.map(({ group }) => group), ["g", null, null]);
  assert.equal(next.activeThreads[1], arrange(own, answer([item("a"), item("b", { under: "e:a" })]), plain).activeThreads[1], "the same copy, so its row isn't drawn again");
});
test("nonsense in an answer is dropped", () => {
  for (const value of [null, 3, "x", { items: "x" }, { items: [null, 1, {}, { id: 5 }, { id: "e:unknown" }] }]) assert.equal(readAnswer(value, new Set(["e:a"])).items.size, 0);
  const odd = readAnswer({ items: [item("a", { section: "nowhere", html: 5, under: 7, color: {} })], controls: [null, { id: "x" }, { id: "ok", options: { a: 1 } }] }, new Set(["e:a"]));
  assert.deepEqual(odd.items.get("e:a"), { id: "e:a", hidden: false, under: undefined, html: undefined, after: undefined, color: undefined, section: undefined });
  assert.deepEqual(odd.controls, [{ id: "ok", label: "ok", options: { a: "1" } }]);
});
test("a thousand threads take less than a few milliseconds", () => {
  const threads = Array.from({ length: 1000 }, (_, index) => thread(`t${index}`)), own = list({ activeThreads: threads });
  const given = readAnswer({ items: threads.map(({ id }, index) => ({ id: `e:${id}`, under: index % 5 ? `e:t${index - (index % 5)}` : undefined })) }, new Set(threads.map(({ id }) => `e:${id}`)));
  arrange(own, given, plain);
  const start = performance.now();
  for (let round = 0; round < 20; round++) arrange(own, given, plain);
  assert.ok((performance.now() - start) / 20 < 10);
});
