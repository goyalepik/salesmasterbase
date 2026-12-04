import assert from "node:assert/strict";
import test from "node:test";
import { ask, entityKeys, findCategories, ranked, sizeShort, type Category, type Report, type Score } from "../src/features/market/domain";

const score = (over: Partial<Score>): Score => ({
  size_cr_low: 500, size_cr_high: 700, size_year: "2025", cagr_pct: 10, cagr_range: null, penetration_pct: 1, online_share_pct: 10,
  ticket_low: 45000, ticket_high: 95000, store_margin_pct: null, concentration: null,
  scores: { size: 2, growth: 3, headroom: 5, store_fit: 5, demo_edge: 5, install_service: 4, ticket: 4, margin: 3 },
  reasons: { size: "s", growth: "g", headroom: "h", store_fit: "f", demo_edge: "d", install_service: "i", ticket: "t", margin: "Margin reason." },
  confidence: { size: "high", growth: "high", headroom: "high", store_fit: "high", demo_edge: "high", install_service: "high", ticket: "high", margin: "low" },
  profit_score: 40, profit_score_100: 73, tier: "Lead with", verdict: "Good fit.", ...over,
});
const cat = (name: string, s: Partial<Score>, facts: Category["facts"] = []): Category => ({ name, group: "Kitchen", summary: "", brands: [], facts, score: score(s) });

const report: Report = {
  edition: "November 2026", builtAt: "", method: "", bigCalls: [], amazonReadAt: null, retail: [], sources: [],
  companies: [{ name: "Vijay Sales (retailer)", group: null, summary: "", brands: [], facts: [{ metric: "other", value: "Category mix: mobile phones 33% of revenue.", number: 33, unit: "%", year: "FY24", estimate: false, src: 9 }] }],
  online: [{ name: "Consumer finance", group: null, summary: "", brands: [], facts: [{ metric: "other", value: "About 40% of durables are bought on EMI.", number: 40, unit: "%", year: "2025", estimate: false, src: 7 }] }],
  categories: [
    cat("Dishwashers", { profit_score: 43.5, profit_score_100: 79 }, [{ metric: "market_size", value: "Dishwasher market Rs 600 crore.", number: 600, unit: "₹ crore", year: "2025", estimate: false, src: 1 }]),
    cat("Kitchen chimneys and built-in hobs", { profit_score: 42.5, profit_score_100: 77 }),
    cat("Washing machines and dryers", { profit_score: 38, profit_score_100: 69, tier: "Add next" }),
    cat("TWS earbuds and headphones", { profit_score: 17, profit_score_100: 31, tier: "Avoid for now" }),
  ],
};

test("ranked puts the best profit score first", () => {
  assert.deepEqual(ranked(report.categories).map((c) => c.name)[0], "Dishwashers");
});

test("dishwashers is not read as washing machines", () => {
  assert.deepEqual(findCategories(report, "compare dishwashers and chimneys").map((c) => c.name), ["Dishwashers", "Kitchen chimneys and built-in hobs"]);
  assert.deepEqual(findCategories(report, "front load washing machine").map((c) => c.name), ["Washing machines and dryers"]);
});

test("ask: rankings, one category with a cited fact, and the weakest", () => {
  assert.match(ask(report, "Which categories should we lead with?").lines[1], /^1\. Dishwashers: 79\/100/);
  const size = ask(report, "How big is the dishwasher market?");
  assert.ok(size.lines.some((l) => l.includes("Rs 600 crore")));
  assert.deepEqual(size.cites, [1]);
  assert.match(ask(report, "What should we avoid?").lines[1], /TWS earbuds/);
});

test("ask: free questions find the fact with the rare word", () => {
  const a = ask(report, "EMI share of durables");
  assert.ok(a.lines.some((l) => l.includes("on EMI")));
  assert.deepEqual(a.cites, [7]);
  assert.match(ask(report, "zebra crossings").lines[0], /doesn't cover/);
});

test("sizeShort keeps one unit when both ends share it", () => {
  assert.equal(sizeShort(score({ size_cr_low: 542, size_cr_high: 738 })), "₹542-738 Cr");
});

test("ask: a company named wins over a category word", () => {
  assert.deepEqual(entityKeys("Croma / Infiniti Retail (retailer)"), ["croma", "infiniti retail", "infiniti"]);
  const a = ask(report, "Vijay Sales phones share");
  assert.deepEqual(a.cites, [9]);
  assert.match(a.lines[1], /^Vijay Sales/);
});
