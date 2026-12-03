import assert from "node:assert/strict";
import test from "node:test";
import { applyFilter, groupBy, pnl, totals, waterfall, type Line } from "../src/features/ism/domain";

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
