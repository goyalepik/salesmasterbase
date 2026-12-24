import assert from "node:assert/strict";
import test from "node:test";
import { bestDeals, brief, compare, count, findings, groups, median, percent, rowsFor, rupees, sideOf, signed, storeGroups, toFix, type Filters, type Product, type Store } from "../src/features/prices/domain";

const product = (id: string, price: number, offers: [Store, number][], over: Partial<Product> = {}): Product => ({ id, category: "Phones", brand: "Acme", name: `Acme ${id}`, size: "8GB + 128GB", url: "", price, mrp: null, viewers: 10, offers: offers.map(([store, p]) => ({ store, price: p, url: "" })), ...over });
const all: Filters = { against: "Lowest", category: "", brand: "", words: "" };
const list = [
  product("one", 9000, [["Amazon", 10000], ["Flipkart", 12000]], { viewers: 5 }),
  product("two", 11000, [["Amazon", 10000]], { viewers: 50 }),
  product("three", 10050, [["Flipkart", 10000]], { viewers: 20 }),
  product("four", 15000, [["Vijay Sales", 10000]], { brand: "Other", viewers: 90, mrp: 15000 }),
];

test("compares with the lowest other price, or with one shop", () => {
  const lowest = compare(list[0], "Lowest")!;
  assert.equal(lowest.rival.store, "Amazon"); assert.equal(lowest.diff, -1000); assert.equal(lowest.gap, -0.1);
  assert.equal(compare(list[0], "Flipkart")!.gap, -0.25);
  assert.equal(compare(list[1], "Flipkart"), null, "a shop that does not list the product is left out");
});

test("within 1% is the same price", () => {
  assert.equal(sideOf(0.01), "same"); assert.equal(sideOf(-0.011), "lower"); assert.equal(sideOf(0.011), "higher");
});

test("counts, order and filters", () => {
  const rows = rowsFor(list, all);
  assert.deepEqual(rows.map((r) => r.id), ["one", "three", "two", "four"]);
  assert.deepEqual(count(rows), { total: 4, lower: 1, same: 1, higher: 2, gap: median(rows.map((r) => r.gap)) });
  assert.deepEqual(toFix(rows).map((r) => r.id), ["four", "two"], "most opened first");
  assert.deepEqual(bestDeals(rows).map((r) => r.id), ["one"]);
  assert.deepEqual(rowsFor(list, { ...all, words: "acme TWO" }).map((r) => r.id), ["two"]);
  assert.deepEqual(rowsFor(list, { ...all, brand: "Other" }).map((r) => r.id), ["four"]);
  assert.deepEqual(groups(rows, "brand").map((g) => [g.name, g.total]), [["Acme", 3]], "one product does not make a brand's number");
  assert.deepEqual(storeGroups(list, all).map((g) => [g.name, g.total]), [["Amazon", 2], ["Flipkart", 2], ["Vijay Sales", 1]]);
  assert.equal(median([]), null);
});

test("plain words", () => {
  assert.equal(rupees(149999), "₹1,49,999"); assert.equal(signed(0.005), "Same"); assert.equal(signed(-0.123), "−12%"); assert.equal(signed(0.05), "+5.0%"); assert.equal(percent(0.0999), "10%");
  assert.equal(brief(compare(list[0], "Lowest")!), "EPIK is ₹1,000 cheaper than Amazon. It is the lowest of all 3 shops.");
  assert.equal(brief(compare(list[0], "Flipkart")!), "EPIK is ₹3,000 cheaper than Flipkart. It is the lowest of all 3 shops.");
  assert.match(brief(compare(list[1], "Lowest")!), /₹1,000 more than Amazon\. Matching it means a 9\.1% cut\./);
  assert.match(brief(compare(product("old", 9000, [["Amazon", 12000]], { mrp: 10000 }), "Lowest")!), /above the MRP shown on EPIK/);
  assert.match(brief(compare(list[3], "Lowest")!), /still listed at full MRP/);
});

test("findings point to the biggest gap, the most opened and full MRP", () => {
  const lines = findings(rowsFor(list, all));
  assert.match(lines[0], /^Biggest gap: Acme four.*₹5,000 more/); assert.match(lines[1], /^Fix first: Acme four.*90 people/);
  assert.equal(lines[2], "1 of the 2 that cost more is still at full MRP."); assert.match(lines[3], /^Good for ads: Acme one.*₹1,000 cheaper/);
  assert.deepEqual(findings([]), []);
});
