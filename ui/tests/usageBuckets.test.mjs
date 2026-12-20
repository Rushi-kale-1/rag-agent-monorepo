import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fillUsageBuckets, usageWindow } from "../lib/usageBuckets.mjs";

test("weekly buckets use ISO week years around New Year", () => {
  const { buckets } = usageWindow("week", new Date("2021-01-03T12:00:00Z"));
  assert.equal(buckets.at(-1).period, "2020-W53");
  assert.equal(buckets.at(-1).timestamp, "2020-12-28T00:00:00.000Z");
});

test("monthly buckets do not skip February on the 31st", () => {
  const { buckets } = usageWindow("month", new Date("2024-03-31T12:00:00Z"));
  assert.deepEqual(buckets.slice(-3).map((item) => item.period), ["2024-01", "2024-02", "2024-03"]);
});

test("distinguishes no requests from unreported usage", () => {
  const { buckets } = usageWindow("day", new Date("2026-12-20T12:00:00Z"));
  const result = fillUsageBuckets(buckets, [{ _id: "2026-12-20", inputTokens: 0, outputTokens: 0, reported: 0, requests: 1 }]);
  assert.equal(result.at(-2).inputTokens, 0);
  assert.equal(result.at(-2).requests, 0);
  assert.equal(result.at(-1).inputTokens, null);
  assert.equal(result.at(-1).requests, 1);
});
