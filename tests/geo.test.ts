import { test } from "node:test";
import assert from "node:assert/strict";
import { STATES, MAP_W, MAP_H, project } from "../src/features/geo/india-map";
import { classOf, fitBox, lakhs, niceBreaks, rupees, stateKey, standouts, aov, type GeoSnapshot } from "../src/features/geo/domain";

const m = (orders: number, nmv: number) => ({ orders, customers: orders, units: orders, gmv: nmv * 1.05, nmv });

test("the map has every state and union territory, with Ladakh, Telangana and J&K", () => {
  const names = new Set(STATES.map((s) => stateKey(s.name)));
  for (const n of ["Ladakh", "Jammu and Kashmir", "Telangana", "Karnataka", "Delhi", "Andaman and Nicobar Islands", "Puducherry"]) assert.ok(names.has(stateKey(n)), n);
  assert.equal(STATES.length, 36);
});

test("every state name the sales sheet uses finds its place on the map", () => {
  const sheet = ["Karnataka", "Gujarat", "Uttar Pradesh", "Delhi", "Maharashtra", "Tamil Nadu", "West Bengal", "Haryana", "Telangana", "Punjab", "Bihar", "Madhya Pradesh", "Andhra Pradesh", "Uttarakhand", "Chhattisgarh", "Rajasthan", "Assam", "Odisha", "Kerala", "Jharkhand", "Goa", "Mizoram", "Jammu and Kashmir", "Manipur", "Orissa", "NCT of Delhi", "Jammu & Kashmir"];
  const names = new Set(STATES.map((s) => stateKey(s.name)));
  for (const n of sheet) assert.ok(names.has(stateKey(n)), n);
});

test("cities land inside the map frame, Bengaluru in the south and Delhi in the north", () => {
  const blr = project(77.5946, 12.9716);
  const del = project(77.209, 28.6139);
  for (const [x, y] of [blr, del]) assert.ok(x > 0 && x < MAP_W && y > 0 && y < MAP_H);
  assert.ok(blr[1] > del[1]);
  const ka = STATES.find((s) => s.name === "Karnataka")!;
  assert.ok(blr[0] > ka.box[0] && blr[0] < ka.box[2] && blr[1] > ka.box[1] && blr[1] < ka.box[3]);
});

test("money reads in crore, lakh and thousand", () => {
  assert.equal(lakhs(288.22), "₹2.88 Cr");
  assert.equal(lakhs(21.78), "₹21.8 L");
  assert.equal(lakhs(5.29), "₹5.29 L");
  assert.equal(lakhs(0.65), "₹65K");
  assert.equal(rupees(47561), "₹47.6K");
  assert.equal(aov(m(10, 5)), 50000);
});

test("colour steps are round numbers, rising, and every value falls in a step", () => {
  const vals = [128.5, 25.7, 18.4, 18, 17.7, 10.8, 10, 7, 7, 6.9, 6, 5.3, 5.3, 4.9, 2.9, 2.25, 2, 2, 1.4, 1, 0.86, 0.7, 0.65, 0.18];
  const b = niceBreaks(vals, 6);
  assert.ok(b.length >= 4 && b.length <= 6);
  for (let i = 1; i < b.length; i++) assert.ok(b[i] > b[i - 1]);
  for (const x of b) assert.ok([1, 2, 2.5, 5].includes(Number((x / 10 ** Math.floor(Math.log10(x))).toPrecision(2))));
  assert.equal(classOf(0, b), -1);
  assert.equal(classOf(0.18, b), 0);
  assert.equal(classOf(128.5, b), b.length);
});

test("zooming fits the state in the frame and never zooms out past India", () => {
  const z = fitBox([400, 800, 500, 900], 1000, 1100);
  assert.ok(z.k > 1 && z.k <= 9);
  assert.ok(Math.abs(z.k * 450 + z.tx - 500) < 1e-6);
  assert.equal(fitBox([0, 0, 1000, 1100], 1000, 1100).k, 1);
});

test("standouts are worked out from the numbers", () => {
  const snap = {
    month: "Test", source: "t", builtAt: "",
    totals: { ...m(100, 100), discount: 5 },
    zones: [{ name: "Bengaluru (BLR)", ...m(40, 40) }, { name: "Outstation", ...m(60, 60) }],
    tiers: [{ name: "Tier 1 (metros)", ...m(60, 60) }, { name: "Tier 2", ...m(10, 10) }, { name: "Tier 3", ...m(30, 30) }],
    noAddress: null,
    states: [],
    cities: [
      { name: "Bengaluru", state: "Karnataka", tier: "Tier 1", lat: 1, lon: 1, ...m(40, 40) },
      { name: "Ahmedabad", state: "Gujarat", tier: "Tier 1", lat: 1, lon: 1, ...m(20, 20) },
      { name: "Patna", state: "Bihar", tier: "Tier 2", lat: 1, lon: 1, ...m(40, 40 - 0.01) },
    ].sort((a, b) => b.nmv - a.nmv),
    categories: [{ name: "Phones", blr: m(5, 5), out: m(45, 45), none: m(0, 0), total: m(50, 50) }],
    brands: [], sources: [], segments: [],
    cityCategoryNmv: { columns: ["Phones", "Kitchen"], rows: [{ city: "Patna", values: [19, 1] }, { city: "Ahmedabad", values: [19, 1] }] },
    cityCategoryOrders: { columns: [], rows: [] },
    cityBrandNmv: { columns: [], rows: [] },
  } as GeoSnapshot;
  const notes = standouts(snap);
  const text = notes.map((n) => `${n.title} ${n.body}`).join("\n");
  assert.match(text, /60% of sales are outside Bengaluru/);
  assert.match(text, /Small towns beat Tier 2/);
  assert.match(text, /90% of phones NMV/);
});
