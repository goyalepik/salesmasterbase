import assert from "node:assert/strict";
import test from "node:test";
import { applyFilter, groupBy, pnl, sameDays, totals, trends, waterfall, type Line, type Snapshot } from "../src/features/ism/domain";
import { fileKey, newestFirst } from "../src/lib/months";

const base: Line = { id: "#PIK1", cx: "a", day: "2026-11-01", cat: "Phones", brand: "Apple", product: "iPhone", hub: "HQ", poc: "Asha", channel: "Home demo", source: "Demo", new: true, followUp: false, gmv: 0, nmv: 0, nmvEx: 0, disc: 0, cogs: 0, nm: 0, paid: 0, due: 0, status: "Delivered", tat: 2, city: "", qty: 1, order: 1 };
const lines: Line[] = [
  { ...base, gmv: 120000, nmv: 118000, nmvEx: 100000, disc: 2000, cogs: 90000, nm: 10000, paid: 118000 },
  { ...base, id: "#PIK2", cx: "b", cat: "Kitchen", poc: "Ravi", channel: "Website", new: false, gmv: 11800, nmv: 11800, nmvEx: 10000, cogs: null, nm: null, due: 11800 },
];

test("totals: margin only over costed lines, orders as finance counts them", () => {
  const t = totals(lines);
  assert.equal(t.nmv, 129800);
  assert.equal(t.orders, 2);
  assert.equal(t.nm, 10000);
  assert.equal(t.nmPct, 0.1, "the uncosted kitchen line is not in the margin");
  assert.equal(t.uncosted, 1);
  assert.equal(t.customers, 2);
  assert.equal(t.repeatCustomers, 1);
  assert.ok(Math.abs((t.collectedPct ?? 0) - 118000 / 129800) < 1e-9);
});

test("filters and groups", () => {
  assert.equal(applyFilter(lines, { cat: "Kitchen" }).length, 1);
  const g = groupBy(lines, (l) => l.channel);
  assert.equal(g[0].key, "Home demo");
  assert.ok(Math.abs(g[0].share - 118000 / 129800) < 1e-9);
});

test("P&L: down to EBITDA for the whole month, only to net margin when filtered", () => {
  const fin = { "Demo Partner Cost-Existing": 1000, "Hub Cost": 500, "Outward Logistics": 500, "Salary Cost": 3000, "Demo Parter Cost New": 0, "Rent and Utilities": 0, "Professional Fees": 0, "Marketing Consultants": 0 };
  const whole = pnl(totals(lines), fin, true);
  assert.equal(whole.at(-1)?.label, "EBITDA");
  assert.equal(whole.at(-1)?.value, 10000 - 2000 - 3000);
  assert.equal(pnl(totals(lines), fin, false).at(-1)?.label, "Net margin");
  const bars = waterfall(whole);
  assert.equal(bars[1].from, bars[0].to, "discounts start where GMV ends");
  assert.equal(bars[1].to, 131800 - 2000);
});

test("a month finance has not costed or closed shows no margin and no EBITDA", () => {
  const month = [...lines, { ...base, id: "#PIK3", cx: "c", gmv: 590000, nmv: 590000, nmvEx: 500000, cogs: null, nm: null }], t = totals(month);
  assert.equal(t.nmPct, null, "a cost on 1 of 3 lines says nothing about the month");
  assert.equal(pnl(t, {}, true).at(-1)?.label, "Net revenue (NMV ex GST)");
  assert.equal(pnl(totals(lines), {}, true).at(-1)?.label, "Net margin", "costed but not closed");
});

test("a month in progress is compared with the same days of the month before", () => {
  const before = { lines: [{ ...base, day: "2026-11-05" }, { ...base, day: "2026-11-25" }] } as Snapshot;
  assert.equal(sameDays(before, "2026-12-20").length, 1);
  assert.equal(sameDays(before, "2026-12-30").length, 2);
  assert.equal(trends([{ ...base, day: "2026-12-02" }], "2026-12", "2026-12-20").nmv.length, 20);
  assert.deepEqual(newestFirst([{ month: "November 2026" }, { month: "January 2027" }]).map((x) => fileKey(x.month)), ["jan27", "nov26"]);
});
