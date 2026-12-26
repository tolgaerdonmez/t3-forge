import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, type Drop, lift, NO_ANSWER, readAnswer, type Sections, withMove, withoutOrder } from "../../host/list/arrange.ts";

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
test("threads the mod leaves out stay, new ones first", () => {
  const own = list({ activeThreads: ["a", "b", "c"].map((id) => thread(id)) });
  assert.equal(ids(arrange(own, answer([item("c"), item("a")]), plain).activeThreads), "b c a");
});
test("members follow their lead into its section, in the mod's order", () => {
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
test("a list answer names where number jumps lead, up to nine known threads", () => {
  const known = new Set(["e:a", "e:b", "e:c", "e:d"]);
  assert.deepEqual(readAnswer({ items: [] }, known).jumps, []);
  assert.deepEqual(readAnswer({ items: [], jumps: ["e:c", "gone", "e:a", "e:c", 7, null] }, known).jumps, ["e:c", "e:a"]);
  const many = Array.from({ length: 12 }, (_, index) => `e:t${index + 1}`), all = new Set([...known, ...many]);
  assert.deepEqual(readAnswer({ items: [], jumps: many }, all).jumps, many.slice(0, 9));
  assert.deepEqual(readAnswer({ items: [], jumps: "e:a" }, known).jumps, []);
  assert.deepEqual(readAnswer({ items: [], jumps: [""] }, known).jumps, []);
});
test("a thousand threads take less than a few milliseconds", () => {
  const threads = Array.from({ length: 1000 }, (_, index) => thread(`t${index}`)), own = list({ activeThreads: threads });
  const given = readAnswer({ items: threads.map(({ id }, index) => ({ id: `e:${id}`, under: index % 5 ? `e:t${index - (index % 5)}` : undefined })) }, new Set(threads.map(({ id }) => `e:${id}`)));
  arrange(own, given, plain);
  const start = performance.now();
  for (let round = 0; round < 20; round++) arrange(own, given, plain);
  assert.ok((performance.now() - start) / 20 < 10);
});
test("a move puts one before another, after the last, and leaves the rest", () => {
  const order = new Map([["a", 0], ["a1", 1], ["b", 2], ["c", 3]]), names = (next: ReadonlyMap<string, number>) => [...next.keys()].join(" ");
  assert.equal(names(withMove(order, { id: "c", before: "a", after: null })), "c a a1 b");
  assert.equal(names(withMove(order, { id: "a", before: null, after: "c" })), "a1 b c a");
  assert.equal(withMove(order, { id: "a", before: "gone", after: null }), order);
});
test("a held row lands where its edge passes the middle of another", () => {
  const blocks = [{ id: "a", top: 0, height: 100 }, { id: "b", top: 101, height: 40 }, { id: "c", top: 142, height: 40 }];
  assert.deepEqual(lift(blocks, "a", 10, 1), { move: null, aside: new Map() });
  assert.deepEqual(lift(blocks, "a", 30, 1), { move: { id: "a", before: "c", after: "b" }, aside: new Map([["b", -101]]) });
  assert.deepEqual(lift(blocks, "c", -200, 1), { move: { id: "c", before: "a", after: null }, aside: new Map([["a", 41], ["b", 41]]) });
  assert.deepEqual(lift(blocks, "gone", 5, 1).move, null);
});
test("while a mod has the order, a drag settles, pins and wakes, and writes no order", () => {
  const plan = (own: Drop) => withoutOrder(own);
  assert.deepEqual(plan({ kind: "settle" }), { kind: "settle" });
  assert.deepEqual(plan({ kind: "reorder-pinned", assignments: [1] }), { kind: "none" });
  assert.deepEqual(plan({ kind: "move-active", assignments: [1], unpin: false, unsettle: false, unsnooze: false }), { kind: "none" });
  assert.deepEqual(plan({ kind: "move-active", assignments: [1], unpin: true }), { kind: "move-active", assignments: [], unpin: true });
  assert.deepEqual(plan({ kind: "pin", extraAssignments: [1] }), { kind: "pin", extraAssignments: [] });
  // One that has an order of its own is pinned from its menu.
  assert.deepEqual(withoutOrder({ kind: "pin" }, true), { kind: "none" });
  assert.deepEqual(withoutOrder({ kind: "move-active", unpin: true }, true), { kind: "none" });
  assert.deepEqual(withoutOrder({ kind: "settle" }, true), { kind: "settle" });
  // One that stays isn't settled, and wakes as always.
  assert.deepEqual(withoutOrder({ kind: "settle" }, true, true), { kind: "none" });
  assert.deepEqual(withoutOrder({ kind: "pin", extraAssignments: [1] }, false, true), { kind: "pin", extraAssignments: [] });
});
