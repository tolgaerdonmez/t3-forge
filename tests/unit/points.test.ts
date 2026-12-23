import assert from "node:assert/strict";
import { test } from "node:test";
import { POINTS } from "../../seams/points.ts";

test("no function of T3 Code is wrapped twice, and no key names two places", () => {
  const twice = (all: readonly string[]) => all.filter((one, i) => all.indexOf(one) !== i);
  assert.ok(POINTS.length > 10);
  assert.deepEqual(twice(POINTS.map(({ file, name }) => `${file} ${name}`)), []);
  assert.deepEqual(twice(POINTS.map(({ key }) => key)), []);
});
