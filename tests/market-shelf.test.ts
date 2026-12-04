import assert from "node:assert/strict";
import test from "node:test";
import { brandName, buildShelf, cutFor, makeBands, money, subtypeOf, type RawItem } from "../src/features/market/shelf";

const item = (rank: number, title: string, price: number, extra: Partial<RawItem> = {}): RawItem => ({ rank, title, price, ...extra });

test("brand names are cleaned and cased", () => {
  assert.equal(brandName("Visit the ECOVACS Store", "ECOVACS DEEBOT N30"), "Ecovacs");
  assert.equal(brandName(null, "dreame L50 Plus Self-Emptying Robot Vacuum"), "Dreame");
  assert.equal(brandName(null, "LG 1.5 Ton 5 Star AI DUAL Inverter Split AC"), "LG");
  assert.equal(brandName(null, "Eureka Forbes Aquaguard Aura"), "Eureka Forbes");
});

test("sub-types come from the title, per category", () => {
  assert.equal(subtypeOf("Robot vacuum cleaners", "Ecovacs N30 Plus 2-in-1 Robot Vacuum & Mop, Auto Empty"), "Auto-empty station");
  assert.equal(subtypeOf("Robot vacuum cleaners", "ILIFE V5s Pro Robot Vacuum and Mop"), "Vacuum + mop");
  assert.equal(subtypeOf("Home security cameras and video doorbells", "Qubo Smart Video Doorbell"), "Video doorbell");
  assert.equal(subtypeOf("Washing machines and dryers", "Samsung 8 kg Front Load Washing Machine"), "Front load");
  assert.equal(subtypeOf("Dishwashers", "Bosch 13 Place Settings Free Standing Dishwasher"), "Free-standing");
});

test("price bands are four readable ranges", () => {
  const bands = makeBands([9000, 12000, 15000, 18000, 22000, 26000, 31000, 45000, 60000]);
  assert.equal(bands.length, 4);
  assert.match(bands[0].label, /^Under ₹/);
  assert.match(bands[3].label, /\+$/);
  assert.equal(money(32994), "₹33K");
  assert.equal(money(250000), "₹2.5 L");
});

test("Amazon uses the bought-last-month badge; the top 20% and accessories", () => {
  const raw = { category: "Robot vacuum cleaners", items: [
    item(1, "Ecovacs N30 Plus Robot Vacuum & Mop, Auto Empty", 33000, { bought_n: 1000, asin: "A1" }),
    item(2, "Dreame L10s Robot Vacuum and Mop", 25000, { bought_n: 500, asin: "A2" }),
    item(3, "Eureka Forbes Robot Vacuum", 15000, { bought_n: 200, asin: "A3" }),
    item(4, "Narwal Freo X Robot Vacuum Mop Self-Empty", 70000, { bought_n: 100, asin: "A4" }),
    item(5, "ILIFE V5s Robot Vacuum", 9000, { bought_n: 100, asin: "A5" }),
    item(6, "Dreame Cleaning Solution Refill for Robot", 999, { bought_n: 5000, asin: "A6" }),
    item(7, "Ecovacs N30 Plus Robot Vacuum & Mop, Auto Empty", 33000, { asin: "A1", source: "bestsellers" }),
  ] };
  const cut = cutFor("amazon", raw.category, raw, makeBands([33000, 25000, 15000, 70000, 9000]));
  assert.equal(cut.signal, "bought");
  assert.equal(cut.left, 1);
  assert.equal(cut.count, 5);
  assert.equal(cut.units, 1900);
  assert.equal(cut.products[0].brand, "Ecovacs");
  assert.equal(cut.pareto.top, 1);
  assert.ok(Math.abs(cut.pareto.share - 1000 / 1900) < 1e-9);
  assert.equal(cut.brands[0].label, "Ecovacs");
});

test("both marketplaces blend into one plan", () => {
  const view = buildShelf([
    { market: "amazon", readAt: "2026-12-03", where: null, categories: [{ category: "Air fryers", items: [
      item(1, "Philips Air Fryer HD9200", 7000, { bought_n: 2000 }), item(2, "Inalsa Air Fryer 4.2L", 4000, { bought_n: 1000 }),
      item(3, "AGARO Air Fryer Oven 12L", 9000, { bought_n: 500 }), item(4, "Prestige Air Fryer", 5000, { bought_n: 400 }), item(5, "Havells Air Fryer Dual Basket", 11000, { bought_n: 100 }),
    ] }] },
    { market: "flipkart", readAt: "2026-12-03", where: null, categories: [{ category: "Air fryers", items: [
      item(1, "Philips Air Fryer HD9252", 8000, { ratings: 20000 }), item(2, "Inalsa Air Fryer", 4500, { ratings: 9000 }), item(3, "Pigeon Air Fryer", 3500, { ratings: 8000 }),
      item(4, "Prestige Air Fryer", 5000, { ratings: 3000 }), item(5, "Havells Air Fryer", 9000, { ratings: 1000 }),
    ] }] },
  ]);
  const c = view.categories[0];
  assert.equal(c.flipkart?.signal, "ratings");
  assert.equal(c.both.brands[0].label, "Philips");
  assert.ok(c.plan[0].startsWith("Brands: Philips"));
  assert.ok(c.plan.some((l) => l.startsWith("Hero products:")));
  assert.equal(view.brands[0].brand, "Philips");
});

test("Flipkart variants sharing one ratings pool count once", () => {
  const raw = { category: "Robot vacuum cleaners", items: [
    item(1, "Mi MJSTL Robotic Floor Cleaner", 9000, { ratings: 6600, rating: 4.2 }),
    item(2, "Mi S10 Robotic Floor Cleaner", 19000, { ratings: 6600, rating: 4.2 }),
    item(3, "Eureka Forbes Robot Vacuum", 15000, { ratings: 900, rating: 4 }),
    item(4, "ILIFE Robot Vacuum", 12000, { ratings: 800, rating: 4.1 }),
    item(5, "Ecovacs Robot Vacuum", 30000, { ratings: 700, rating: 4.3 }),
    item(6, "Dreame Robot Vacuum", 28000, { ratings: 600, rating: 4.4 }),
  ] };
  const cut = cutFor("flipkart", raw.category, raw, makeBands([9000, 19000, 15000, 12000, 30000, 28000]));
  assert.equal(cut.count, 5);
  assert.equal(cut.left, 0);
});

test("consumables and look-alikes stay out of the category", async () => {
  const { fits } = await import("../src/features/market/shelf");
  assert.equal(fits("Dishwashers", "Finish All in One Dishwasher Tablets, 60 Count"), false);
  assert.equal(fits("Dishwashers", "Bosch 13 Place Settings Free Standing Dishwasher"), true);
  assert.equal(fits("Water heaters / geysers", "Bajaj 1500W Immersion Water Heater Rod"), false);
  assert.equal(fits("Water heaters / geysers", "Crompton 15L Storage Water Heater Geyser"), true);
  assert.equal(fits("Smart / multi cookers (Thermomix-type included)", "Multipurpose electric kettle 1.5L"), false);
  assert.equal(fits("Washing machines and dryers", "Mini portable washing machine foldable"), false);
  assert.equal(fits("Soundbars and home theatre", "boAt Stone portable bluetooth speaker"), false);
  assert.equal(fits("Soundbars and home theatre", "Sony HT-S20R 5.1ch Dolby Digital Soundbar"), true);
});

test("a plain product word in front is not a brand", () => {
  assert.equal(brandName("Coffee", "Coffee Machine 2 Lane Fully Automatic"), "Unbranded");
  assert.equal(brandName(null, "Philips HD9252 Air Fryer"), "Philips");
});

test("two-word brands keep both words", () => {
  assert.equal(brandName(null, "E GATE Atom 3X Projector"), "E Gate");
  assert.equal(brandName(null, "Dr Trust USA Massager"), "Dr Trust");
  assert.equal(brandName(null, "CP PLUS 2MP Wi-Fi camera"), "CP Plus");
  assert.equal(brandName(null, "3-in-1 Cordless Vacuum"), "Unbranded");
});

test("a cut-short brand field is completed from the title", () => {
  assert.equal(brandName("E", "E GATE Atom 3X Projector"), "E Gate");
  assert.equal(brandName("Dr", "Dr Trust USA Massager"), "Dr Trust");
});
