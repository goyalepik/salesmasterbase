import assert from "node:assert/strict";
import test from "node:test";
import { readMonthFile } from "../src/lib/month-file";

test("only a sound file for a month the site shows is accepted", () => {
  const line = { day: "2026-12-02", nmv: 1, gmv: 1, poc: "Asha" }, read = (d: unknown) => readMonthFile(JSON.stringify(d));
  assert.deepEqual(read({ month: "December 2026", lines: [line] }), { kind: "monitor", month: "December 2026" });
  assert.deepEqual(read({ month: "December 2026", states: [{}], cities: [], totals: { nmv: 1 } }), { kind: "map", month: "December 2026" });
  for (const bad of [null, {}, { month: "December 2026" }, { month: "March 2020", lines: [line] }, { month: "December 2026", lines: [] }, { month: "November 2026", lines: [line] }, { month: "December 2026", lines: [null] }]) assert.equal(typeof read(bad), "string");
  assert.equal(typeof readMonthFile("not json"), "string");
});
