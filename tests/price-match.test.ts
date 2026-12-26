import assert from "node:assert/strict";
import test from "node:test";
import { applyChoices, choiceKey, compare, sheet, thin, type Product, type Snapshot } from "../src/features/prices/domain";
import { bestMatch, judge, modelCodes, searchesFor, specs, type Listing, type Own } from "../src/features/prices/match";
import { categoryOf, mergeScan, tidy } from "../src/features/prices/merge";
import { flipkartListings, flipkartPage, ownPage, ownsOf, productPages, robotsAllow, vijaySalesListings } from "../src/features/prices/read";

const own = (name: string, brand: string, price: number, slug = "", over: Partial<Own> = {}): Own => ({ sku: "EP-1", name, brand, price, mrp: null, inStock: true, url: `https://getepik.in/live/product/${slug}`, ...over });
const at = (title: string, price: number, url = "https://shop.example/p/1/x"): Listing => ({ title, price, url });
const level = (o: Own, l: Listing) => judge(o, l)?.level ?? null;

test("model codes are found; sizes, chips and names are not codes", () => {
  assert.deepEqual(modelCodes("LG | 12 kg | Front Load Washing Machine | FHP1412Z5O"), ["fhp1412z5o"]);
  assert.deepEqual(modelCodes("Philips Trimmer | MG7707/15"), ["mg770715"]);
  assert.deepEqual(modelCodes("ASUS Vivobook 15 | Intel Core i3-1315U | 512GB SSD | 1700W | 150AW | 12-in-1 | FHD 1920x1080 | Galaxy Watch9"), []);
});

test("the maker's code makes it exact, also inside a longer code", () => {
  const haier = own("Haier 190 L 3 Star Direct Cool Single Door Refrigerator | HRD-2103", "Haier", 24125);
  assert.equal(level(haier, at("Haier 190L 3 Star Refrigerator (HRD-2103BNSA-P)", 15590)), "exact");
  assert.equal(level(haier, at("Haier 190 L Direct Cool Single Door 3 Star Refrigerator", 17390)), "check");
  assert.equal(level(haier, at("Haier 220L 3 Star Refrigerator (HRD-2103)", 17390)), "check", "same code, another capacity");
  const tuf = own("ASUS TUF Gaming A15 Gaming Laptop | FA506NCG-HN443W", "ASUS", 118990);
  assert.equal(level(tuf, at("Asus TUF A15 Gaming Laptop FA506NCG-HN443WS", 97290)), "check", "one more letter is another laptop");
  assert.equal(level(own("Haier 32 inch HD Ready LED Google TV | 32A9G", "Haier", 32390), at("Haier 80 cm (32 inch) HD Ready Smart QLED Google TV (32A9G/Q)", 16990)), "check", "another panel");
  assert.equal(level(own("MSI PRO MP273U | 27 inch Monitor", "MSI", 16500), at("MSI 27 inch 4K Monitor (PRO MP273UP E6)", 20034)), "check");
  assert.notEqual(level(own("MSI PRO E12", "MSI", 22250), at("MSI 34 inch Curved Monitor (PRO MP341CQW E12)", 27999)), "likely");
  assert.equal(level(own("Acer Aspire 3 A325-53 Laptop | Intel Core i5-1334U", "Acer", 62990), at("Acer Aspire Intel Core i3 13th Gen 1305U A325-53 Laptop", 48748)), "check", "another processor");
  assert.notEqual(level(own("Garmin Fenix 8 AMOLED Sapphire Unisex Smartwatch", "Garmin", 135990), at("GARMIN Fenix 8 amoled sapphire (43 mm)", 121990)), "likely", "we don't say the size");
  assert.equal(level(own("Kaff CTQ773B 3 Burner Gas Cooktop", "Kaff", 9790), at("Kaff CTQ 77 3B AI Glass Cooktop", 8389)), "check");
  assert.equal(level(own("A O Smith Under Counter | U2Pro+", "A O Smith", 16660), at("AO Smith U2 Pro Water Purifier", 13990)), "check");
});

test("look-alikes are not matches", () => {
  const n6 = own("OnePlus Nord N6 5G", "OnePlus", 22100, "oneplus-nord-n6-5g-4gb-ram-128gb-storage-mint");
  assert.equal(level(n6, at("OnePlus N6x 5G (4GB RAM, 128GB Storage)", 22999)), null);
  assert.equal(level(own("Samsung 236 L Double Door Refrigerator | 1 Star", "Samsung", 31174), at("Samsung 236L 2 Star Frost Free Double Door Refrigerator", 28190)), null);
  const buds = own("OnePlus Nord Buds 3 Pro Wireless Earbuds", "OnePlus", 2799);
  assert.notEqual(level(buds, at("OnePlus Buds Pro 3 True Wireless In-Ear Buds", 3500)), "likely");
  assert.equal(level(buds, at("OnePlus Nord Buds 3 Pro True Wireless Earbuds", 3099)), "likely");
  assert.equal(level(own("ASUS Vivobook 15 Laptop | Intel Core i3-1315U | 8GB RAM | 512GB SSD", "ASUS", 50990), at("ASUS Vivobook 15 Laptop Core 3 100U (8 GB/512 GB SSD)", 51490)), "check");
  assert.notEqual(level(own("Kaff 4 Brass Burner Built-in Hob", "Kaff", 51990, "x", { size: "ASF 784" }), at("Kaff Built in Hob PRS 654 with 4 Burners", 39490)), "likely", "a count is not a name");
  assert.notEqual(level(own("Kuvings New Nutri Blender Pro 2", "Kuvings", 4999), at("Kuvings Nutri Blender Pro | 2 jars", 4499)), "likely");
  assert.notEqual(level(own("Sony BRAVIA 3 4K Google TV | 139 cm (55 inch)", "Sony", 86999), at("Sony Bravia 3 II 139 cm (55 inch) 4K TV", 78990)), "likely");
  assert.equal(level(own("Dyson V8 Cyclone Cordless Vacuum Cleaner", "Dyson", 33900), at("Dyson V8 Absolute Cordless Vacuum Cleaner", 29899)), "check");
});

test("phones: size, RAM, network and every word of the name must agree", () => {
  const phone = own("Apple iPhone 17 Pro", "Apple", 174900, "apple-iphone-17-pro-1tb-cosmic-orange");
  assert.equal(level(phone, at("Apple iPhone 17 Pro (Cosmic Orange, 1 TB)", 170900)), "likely");
  assert.equal(level(phone, at("Apple iPhone 17 Pro (Silver, 256 GB)", 130900)), null);
  assert.equal(level(phone, at("Apple iPhone 17 (Black, 1 TB)", 150000)), null);
  const f70 = own("Samsung Galaxy F70e 5G", "Samsung", 15350, "x", { size: "4GB RAM + 128GB" });
  assert.equal(level(f70, at("Samsung Galaxy F70e 5G (Blue, 128 GB), 6 GB RAM", 17999)), null);
  assert.equal(level(f70, at("Samsung Galaxy F70e 5G (Blue, 128 GB), 4 GB RAM", 15999)), "likely");
  assert.equal(level(f70, at("Samsung Galaxy F70e (Blue, 128 GB), 4 GB RAM", 12999)), "check", "may be the 4G one");
  assert.notEqual(level(own("POCO X8 Power 5G", "POCO", 39999, "x", { size: "8GB RAM + 256GB" }), at("POCO X8 5G (Black, 256 GB), 8 GB RAM", 33999)), "likely");
  const tab = own("Samsung Galaxy Tab S10 FE", "Samsung", 45000, "x", { size: "8GB RAM + 128GB, Wi-Fi" });
  assert.equal(level(tab, at("Samsung Galaxy Tab S10 FE | Wi-Fi + 5G | 8GB RAM | 128GB Storage", 64999)), null);
});

test("accessories, used items and other brands are left out; a wild price is not trusted", () => {
  const vac = own("Dreame L50 Ultra Robot Vacuum Cleaner", "Dreame", 69999);
  assert.equal(level(vac, at("Dust bag for Dreame L50 Ultra Robot Vacuum Cleaner", 60000)), null);
  assert.equal(level(vac, at("Dreame L50 Ultra Robot Vacuum Cleaner (Refurbished)", 50000)), null);
  assert.equal(level(vac, at("Ecovacs L50 Ultra Robot Vacuum Cleaner", 69999)), null);
  assert.equal(level(vac, at("Dreame L50 Ultra Robot Vacuum Cleaner", 9999)), "check");
  assert.equal(level(own("Apple AirPods 4 Wireless Earbuds", "Apple", 17900), at("Apple AirPods 4 Wireless Earbuds", 12800)), "check", "a big gap without a model number");
  assert.equal(level({ ...vac, unsure: true }, at("Dreame L50 Ultra Robot Vacuum Cleaner", 69999)), "check");
});

test("Ultra HD is a screen, not an Ultra model; an address loses its decimal point", () => {
  assert.equal(level(own("Hisense 139 cm (55 inch) 4K UHD Smart TV | 55A6S", "Hisense", 37500), at("Hisense 139 cm (55 inch) Ultra HD (4K) LED Smart Google TV", 36990)), "check");
  const z2 = own("A O Smith | Z2 Pro Vogue | Water Purifier | 6.5 L", "A O Smith", 22521);
  assert.equal(level(z2, at("AO Smith Z2 Pro Vogue Water Purifier", 23999, "https://shop.example/p/1/ao-smith-z2-pro-vogue-water-purifier-6-5-litres-capacity")), "likely");
  assert.equal(specs("Fridge 1 TB 236 Litres 2 Star").litres, 236);
});

test("the surest listing wins, then in stock, then the cheapest; searches start with the code", () => {
  const w = own("Seiko New 5 Sports Men Automatic Watch | SRPD65K1", "Seiko", 40000);
  assert.equal(bestMatch(w, [at("Seiko 5 Sports SRPD65K1", 36000), at("Seiko 5 Sports SRPD65K1", 35999), { ...at("Seiko 5 Sports SRPD65K1", 30000), inStock: false }])?.price, 35999);
  assert.equal(searchesFor(own("LG | 12 kg | Front Load Washing Machine | FHP1412Z5O", "LG", 1))[0], "lg fhp1412z5o");
  assert.deepEqual(searchesFor(own("Apple iPhone 17", "Apple", 1, "apple-iphone-17-256gb-black")), ["apple iphone 17 256gb"]);
  assert.equal(flipkartPage("a+b  c"), "/q/a-b-c");
});

test("our page gives one line per size, at its cheapest colour in stock", () => {
  const v = (sku: string, options: object, price: number, inStock = true) => `{"id":"1","sku":"${sku}","gtin":null,"name":"n","options":${JSON.stringify(options)},"images":["i"],"price":${price},"mrp":9000,"inStock":${inStock}}`;
  const variants = `[${v("A", { Colour: "Blue", Storage: "8GB RAM + 256GB" }, 610)},${v("B", { Colour: "Red", Storage: "8GB RAM + 256GB" }, 600)},${v("C", { Colour: "Red", Storage: "8GB RAM + 512GB" }, 700)},${v("D", { Colour: "Red", Storage: "12GB RAM + 1TB" }, 900, false)}]`;
  const ld = { "@type": "Product", name: "Vivo  V80", brand: { name: "Vivo" }, image: ["pic"], offers: { price: "610", availability: "https://schema.org/InStock" } };
  const page = ownPage(`<script type="application/ld+json">{bad</script><script type="application/ld+json">${JSON.stringify(ld)}</script><script>${JSON.stringify(variants)}</script>`, "https://getepik.in/live/product/vivo-v80-8gb-ram-128gb")!;
  assert.deepEqual(ownsOf(page).map((o) => [o.sku, o.size, o.price, o.unsure]), [["B", "8GB RAM + 256GB", 600, undefined], ["C", "8GB RAM + 512GB", 700, undefined]]);
  assert.equal(level(ownsOf(page)[0], at("vivo V80 (Red, 128 GB), 8 GB RAM", 500)), null, "the size sold decides, not the one in the address");
  assert.equal(ownsOf({ ...page, variants: page.variants.map((x) => ({ ...x, options: { Colour: x.sku } })) })[0].unsure, true, "prices that differ for no stated reason");
  assert.deepEqual(productPages("<loc>https://getepik.in/live/product/a</loc><loc>https://getepik.in/live/brand/b</loc>"), ["https://getepik.in/live/product/a"]);
});

test("shop pages: the selling price and the RAM, never a 'from' price", () => {
  const html = `<div data-id="A1" style="width: 100%;"><a href="/vivo-v80/p/itm1?pid=MOBHR8J29J2Z&amp;lid=1"><img alt="vivo &amp; V80 (Red, 256 GB)"/><span>Upto <!-- -->₹4,150<!-- --> Off on Exchange</span><li>8 GB RAM | 256 GB ROM</li><div class="x">₹35,999</div><div class="y">₹<!-- -->40,000</div></a></div><div data-id="A2"><a href="/x/p/itm2"><img alt="No price"/></a></div>`;
  assert.deepEqual(flipkartListings(html), [{ title: "vivo & V80 (Red, 256 GB), 8 GB RAM", price: 35999, mrp: 40000, url: "https://www.flipkart.com/vivo-v80/p/itm1?pid=MOBHR8J29J2Z", inStock: true }]);
  const item = (sku: string, name: string, value: number) => ({ sku, name, stock_status: "IN_STOCK", price_range: { minimum_price: { final_price: { value } } } });
  assert.deepEqual(vijaySalesListings({ data: { products: { items: [item("1", "A", 5), item("P252427", "A", 4), item("2", "A P252427", 4), item("3", "B", 0)] } } }, (s) => `u${s}`), [{ title: "A", price: 5, url: "u1", inStock: true }]);
  assert.deepEqual(vijaySalesListings(null, () => "u"), []);
});

test("robots.txt is followed", () => {
  const txt = "User-agent: Bad\nDisallow: /\n\nUser-agent: *\nDisallow: /search?\nDisallow: *page=*\nDisallow: /cart$\nAllow: /search?ok";
  for (const [path, ok] of [["/q/dreame", true], ["/search?q=x", false], ["/search?ok=1", true], ["/q/x?page=2", false], ["/cart", false], ["/cartoon", true]] as const) assert.equal(robotsAllow(txt, path), ok, path);
  assert.equal(robotsAllow("", "/anything"), true);
});

const product = (over: Partial<Product> = {}): Product => ({ id: "acme|8|256", category: "Phones", brand: "Acme", name: "Acme X1", size: "8GB + 256GB", url: "https://getepik.in/live/product/acme-x1", price: 100, mrp: null, viewers: 5, offers: [{ store: "Amazon", price: 90, url: "a" }, { store: "Flipkart", price: 80, url: "f" }], ...over });
const base: Snapshot = { readOn: "2026-12-23", products: [product()] };
const x1 = (size: string, price: number) => own("Acme X1", "Acme", price, "acme-x1", { size });

test("a scan refreshes prices, keeps older ones with their date, and adds new products", () => {
  const vac = own("Acme V9 Vacuum Cleaner", "Acme", 500, "acme-v9"), m = (price: number, lv: "exact" | "check" = "exact") => ({ ...at("T", price, `u${price}`), level: lv, why: "w" });
  const s = mergeScan(base, [x1("8GB RAM + 256GB", 110), x1("8GB RAM + 512GB", 150), vac], [
    { own: x1("8GB RAM + 256GB", 110), store: "Flipkart", match: m(85) }, { own: x1("8GB RAM + 512GB", 150), store: "Flipkart", match: m(140, "check") }, { own: vac, store: "Vijay Sales", match: m(450) },
  ], () => 7, "2026-12-25", 5000);
  assert.deepEqual(s.products[0].offers, [{ store: "Amazon", price: 90, url: "a", on: "2026-12-23" }, { store: "Flipkart", price: 85, url: "u85", on: "2026-12-25" }]);
  assert.equal(s.products[0].price, 110); assert.equal(s.products[1].name, "Acme V9 Vacuum Cleaner"); assert.equal(s.products.length, 2);
  assert.deepEqual(s.review?.map((r) => [r.size, r.theirPrice]), [["8GB RAM + 512GB", 140]]);
  assert.equal(mergeScan(base, [x1("8GB RAM + 512GB", 150)], [], () => 0, "2026-12-25", 1).products.length, 0, "a size no longer sold is dropped");
  assert.equal(mergeScan(base, [], [], () => 0, "2026-12-25", 1).products.length, 1, "a page that was not read keeps its line");
});

test("a yes adds the price, a no removes it, and both leave the list", () => {
  const { offers: _offers, ...rest } = product({ id: "v9", name: "Acme V9" }); void _offers;
  const s: Snapshot = { ...base, review: [{ ...rest, store: "Flipkart", theirs: "V9", theirPrice: 70, theirUrl: "r", why: "w" }] }, say = (same: boolean) => ({ same, by: "B", at: "" });
  const yes = applyChoices(s, { [choiceKey("v9", "Flipkart", "r")]: say(true) });
  assert.equal(yes.products.length, 2); assert.equal(compare(yes.products[1], "Lowest")!.rival.price, 70); assert.equal(yes.review!.length, 0);
  const no = applyChoices(s, { [choiceKey("v9", "Flipkart", "r")]: say(false), [choiceKey("acme|8|256", "Flipkart", "f")]: say(false) });
  assert.equal(no.products.length, 1); assert.deepEqual(no.products[0].offers.map((o) => o.store), ["Amazon"]); assert.equal(no.review!.length, 0);
  assert.equal(applyChoices(s, {}).review!.length, 1);
});

test("names, categories, the chart and the Excel file", () => {
  assert.deepEqual(tidy(own("LG | 12 kg | Front Load Washing Machine | FHP1412Z5O", "LG", 1)), { name: "LG Front Load Washing Machine", size: "12 kg · FHP1412Z5O" });
  assert.equal(categoryOf("Philips Hair Dryer"), "Personal care"); assert.equal(categoryOf("Vivo T5 5G", "", "Vivo", "8GB RAM + 256GB"), "Phones"); assert.equal(categoryOf("Redmi Pad 2 Pro", "", "Redmi", "8GB RAM"), "Tablets"); assert.equal(categoryOf("Thing"), "Other");
  assert.deepEqual(thin([1, 2, 3], 5), [1, 2, 3]); assert.deepEqual(thin([0, 1, 2, 3, 4, 5], 3), [1, 3, 5]);
  const csv = sheet([compare(product({ name: "=HYPERLINK(1)" }), "Lowest")!]);
  assert.match(csv, /'=HYPERLINK/); assert.match(csv, /Flipkart,80,20,25/);
});
