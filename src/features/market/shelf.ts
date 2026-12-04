// What sells on Amazon and Flipkart, per category: products, brands, price bands, sub-types, the top 20% and what to stock.
// Pure functions: the server builds a small ShelfView from the raw listings, the page only draws it.

export type Market = "amazon" | "flipkart";

export type RawItem = {
  rank: number; title: string; brand?: string | null; price?: number | null; mrp?: number | null;
  rating?: number | null; ratings?: number | null; reviews?: number | null;
  bought?: string | null; bought_n?: number | null; source?: string | null; sublist?: string | null;
  asin?: string | null; pid?: string | null; tags?: string[] | null;
};
export type RawCategory = { category: string; note?: string | null; items: RawItem[] };
export type RawShelf = { market: Market; readAt: string | null; where: string | null; categories: RawCategory[] };

export type Product = {
  market: Market; title: string; brand: string; price: number | null; mrp: number | null; rating: number | null;
  ratings: number | null; bought: number | null; rank: number; subtype: string; band: number; demand: number; share: number; url: string | null;
};
export type Share = { label: string; share: number; n: number; median: number | null };
export type Signal = "bought" | "ratings" | "rank";
export type MarketCut = {
  market: Market; signal: Signal; products: Product[]; count: number; /** accessories and off-category listings left out */ left: number;
  units: number | null; value: number | null; median: number | null; /** all ratings on the products read */ ratings: number;
  brands: Share[]; bands: Share[]; subtypes: Share[];
  pareto: { top: number; count: number; share: number }; note: string;
};
export type Band = { label: string; lo: number; hi: number | null };
export type ShelfCategory = {
  name: string; bands: Band[]; amazon: MarketCut | null; flipkart: MarketCut | null;
  both: { brands: Share[]; bands: Share[]; subtypes: Share[] }; heroes: Product[]; plan: string[];
};
export type ShelfView = {
  readAt: { amazon: string | null; flipkart: string | null }; where: { amazon: string | null; flipkart: string | null };
  categories: ShelfCategory[]; brands: Array<{ brand: string; value: number; categories: number; leads: number }>;
};

export const MARKET_LABEL: Record<Market, string> = { amazon: "Amazon", flipkart: "Flipkart" };
export const SIGNAL_LABEL: Record<Signal, string> = {
  bought: "bought last month (Amazon's badge)",
  ratings: "number of ratings",
  rank: "position in the list",
};

/* ---------------- money ---------------- */

export function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "-";
  if (n >= 1e7) return `₹${trim(n / 1e7)} Cr`;
  if (n >= 1e5) return `₹${trim(n / 1e5)} L`;
  if (n >= 1e3) return `₹${trim(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
}
const trim = (x: number) => (x >= 100 ? Math.round(x).toString() : x >= 10 ? x.toFixed(x % 1 < 0.05 ? 0 : 1).replace(/\.0$/, "") : x.toFixed(1).replace(/\.0$/, ""));

export function count(n: number | null | undefined): string {
  if (n == null) return "-";
  if (n >= 1e5) return `${trim(n / 1e5)} L`;
  if (n >= 1e3) return `${trim(n / 1e3)}K`;
  return String(Math.round(n));
}

/** Round to a number people read easily: 23,456 -> 25,000. */
export function nice(x: number): number {
  if (x <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(x));
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
  const m = x / p;
  return steps.reduce((best, s) => (Math.abs(s - m) < Math.abs(best - m) ? s : best), 1) * p;
}

/** Four price bands from the category's own prices (quartiles, rounded). */
export function makeBands(prices: number[]): Band[] {
  const ps = prices.filter((p) => p > 0).sort((a, b) => a - b);
  if (ps.length < 4) return [{ label: "All prices", lo: 0, hi: null }];
  const q = (f: number) => ps[Math.min(ps.length - 1, Math.floor(f * ps.length))];
  const cuts = [...new Set([nice(q(0.25)), nice(q(0.5)), nice(q(0.75))])].filter((c) => c > 0).sort((a, b) => a - b);
  const bands: Band[] = [];
  let lo = 0;
  for (const c of cuts) { bands.push({ label: lo ? `${money(lo)}-${money(c).replace("₹", "")}` : `Under ${money(c)}`, lo, hi: c }); lo = c; }
  bands.push({ label: `${money(lo)}+`, lo, hi: null });
  return bands;
}
const bandOf = (bands: Band[], price: number | null) => (price == null ? -1 : bands.findIndex((b) => price >= b.lo && (b.hi == null || price < b.hi)));

/* ---------------- brands, accessories, sub-types ---------------- */

const BRAND_CASE: Record<string, string> = {
  "e gate": "E Gate", egate: "E Gate", "dr physio": "Dr Physio", "dr trust": "Dr Trust", "dr. trust": "Dr Trust", "cp plus": "CP Plus", "bombay shaving": "Bombay Shaving Co", dji: "DJI",
  lg: "LG", tcl: "TCL", ifb: "IFB", hp: "HP", jbl: "JBL", boat: "boAt", iqoo: "iQOO", oneplus: "OnePlus", ecovacs: "Ecovacs",
  dreame: "Dreame", mi: "Xiaomi", xiaomi: "Xiaomi", redmi: "Redmi", poco: "POCO", oppo: "OPPO", vivo: "vivo", realme: "realme",
  agaro: "AGARO", inalsa: "Inalsa", kent: "Kent", aquaguard: "Aquaguard", eureka: "Eureka Forbes", "eureka forbes": "Eureka Forbes",
  "ao smith": "A. O. Smith", "a.o.": "A. O. Smith", bosch: "Bosch", ttk: "Prestige", prestige: "Prestige", havells: "Havells",
  crompton: "Crompton", atomberg: "Atomberg", asus: "ASUS", msi: "MSI", dell: "Dell", lenovo: "Lenovo", acer: "Acer", apple: "Apple",
  samsung: "Samsung", sony: "Sony", philips: "Philips", panasonic: "Panasonic", voltas: "Voltas", daikin: "Daikin", haier: "Haier",
  whirlpool: "Whirlpool", godrej: "Godrej", "blue star": "Blue Star", bluestar: "Blue Star", "lloyd": "Lloyd", carrier: "Carrier",
  noise: "Noise", fireboltt: "Fire-Boltt", "fire-boltt": "Fire-Boltt", amazfit: "Amazfit", garmin: "Garmin", dyson: "Dyson",
  narwal: "Narwal", roborock: "Roborock", eufy: "eufy", ilife: "ILIFE", milagrow: "Milagrow", qubo: "Qubo", "tp-link": "TP-Link",
  wonderchef: "Wonderchef", bajaj: "Bajaj", usha: "Usha", orient: "Orient", symphony: "Symphony", pigeon: "Pigeon", "morphy": "Morphy Richards",
  faber: "Faber", elica: "Elica", hindware: "Hindware", glen: "Glen", kaff: "Kaff", "v-guard": "V-Guard", racold: "Racold",
};

/** A title that starts with a plain product word has no brand in front ("Coffee Frother Electric ..."). */
const GENERIC_FIRST_WORD = /^(\d+-in-\d+|coffee|electric|portable|mini|smart|automatic|digital|wireless|new|premium|professional|rechargeable|cordless|handheld|kitchen|home|multi|multipurpose|stainless|heavy|high|ultra|air|water|robot|vacuum|massage|massager|hair|tv|led|4k|bluetooth|gaming|fitness|camera|cctv|wifi|door|lock|treadmill)$/i;

export function brandName(raw: string | null | undefined, title: string): string {
  const src = (raw && raw.trim() && !/^visit the/i.test(raw) ? raw : title).replace(/^visit the\s+/i, "").replace(/\s+store$/i, "").trim();
  const low = src.toLowerCase();
  const titleLow = title.toLowerCase();
  for (const k of Object.keys(BRAND_CASE).filter((k) => k.includes(" ")).sort((a, b) => b.length - a.length)) {
    if (low.startsWith(k) || (titleLow.startsWith(k) && k.startsWith(low.split(/\s+/)[0]))) return BRAND_CASE[k];
  }
  const first = low.split(/[\s,(|]+/)[0].replace(/[^a-z0-9.+-]/g, "");
  if (BRAND_CASE[first]) return BRAND_CASE[first];
  const word = src.split(/[\s,(|]+/)[0].replace(/[^A-Za-z0-9.+-]/g, "");
  if (!word) return "Unknown";
  if (GENERIC_FIRST_WORD.test(word)) return "Unbranded";
  return word.length <= 3 && word === word.toUpperCase() ? word : word[0].toUpperCase() + word.slice(1).toLowerCase();
}

/** What a product title must mention to count in the category (searches pull in neighbours). */
const RELEVANT: Array<[RegExp, RegExp]> = [
  [/robot vacuum/i, /robot|robotic/i], [/stick vacuum/i, /vacuum|cleaner/i], [/floor washer/i, /wash|wet|vacuum|mop/i],
  [/water purifier/i, /purifier|\bro\b|water filter/i], [/air purifier/i, /purifier/i], [/dehumidifier/i, /dehumidifier/i],
  [/air conditioner/i, /\bac\b|air conditioner|split|window/i], [/air cooler/i, /cooler/i], [/ceiling fan/i, /\bfan\b/i],
  [/geyser|water heater/i, /geyser|water heater|immersion/i], [/mixer|juicer/i, /mixer|grinder|juicer|blender|processor/i],
  [/air fryer/i, /fryer/i], [/coffee/i, /coffee|espresso|cappuccino/i], [/dishwasher/i, /dishwasher/i], [/microwave|otg/i, /microwave|\botg\b|oven/i],
  [/chimney|hob/i, /chimney|\bhob\b|cooktop|stove|burner/i], [/refrigerator/i, /refrigerator|fridge/i], [/washing machine/i, /washing machine|washer/i],
  [/cooker/i, /cooker|kettle|cooking|multi|chef/i], [/television/i, /\btv\b|television|display/i], [/projector/i, /projector/i],
  [/soundbar|home theatre/i, /soundbar|sound bar|home theat|\d\.\d(\.\d)? ?ch|channel/i], [/smartphone/i, /phone|5g|4g|iphone|galaxy|mobile/i],
  [/tablet/i, /\btab|pad\b|ipad|tablet/i], [/laptop/i, /laptop|notebook|macbook|chromebook/i], [/smartwatch|fitness band/i, /watch|band|tracker|\bring\b/i],
  [/earbuds|headphone/i, /earbud|buds|headphone|earphone|neckband|airpods|\btws\b/i], [/speaker/i, /speaker|echo|soundbar/i],
  [/security camera|doorbell/i, /camera|doorbell|cctv|\bcam\b/i], [/camera/i, /camera|gopro|insta360|osmo|instax/i],
  [/gaming console/i, /playstation|ps5|xbox|nintendo|switch|console|gaming/i], [/hair dryer/i, /hair|dryer|straighten|curler|styler/i],
  [/trimmer|shaver/i, /trimmer|shaver|clipper|groom|razor|epilator/i], [/massag/i, /massag/i], [/door lock/i, /\block\b/i],
  [/fitness|treadmill/i, /treadmill|walking pad|cycle|bike|dumbbell|fitness|exercise/i],
];
/** Things the marketplaces list under a category that are not the product itself (consumables, look-alikes). */
const EXCLUDE: Array<[RegExp, RegExp]> = [
  [/dishwasher/i, /detergent|tablets?\b|tabs\b|powder|\bsalt\b|rinse aid|\bgel\b|\bpods?\b|cleaner|descal/i],
  [/cooker/i, /kettle/i],
  [/coffee/i, /frother|vending|\bmug\b|\bcups?\b/i],
  [/washing machine/i, /\bmini\b|portable|bucket|foldable|sock washer/i],
];
/** Types that are not really the category (shown in the note, left out of the numbers). */
const OFF_TYPES = new Set(["Moisture absorber bags", "Biometric devices (not locks)", "Filters and parts", "Controllers", "Immersion rod"]);

/** True when a listing is the category's own product: not an accessory, not a neighbour from the search. */
export function fits(category: string, title: string): boolean {
  if (isAccessory(title)) return false;
  const rule = RELEVANT.find(([c]) => c.test(category));
  if (rule && !rule[1].test(title)) return false;
  if (EXCLUDE.some(([c, x]) => c.test(category) && x.test(title))) return false;
  return !OFF_TYPES.has(subtypeOf(category, title));
}

const ACCESSORY = /\b(refill|replacement|spare|compatible with|cover for|cleaning solution|side brush(es)?|mop pads?|mop cloths?|dust bags?|filter for|filters for|remote for|stand for|wall mount|screen protector|tempered glass|back cover|case for|strap for|charger for|cartridge)\b/i;
export const isAccessory = (title: string) => ACCESSORY.test(title);

type Rule = [RegExp, string];
const SUBTYPES: Array<[RegExp, Rule[], string]> = [
  [/robot vacuum/i, [[/self[- ]?empt|auto[- ]?empt|auto[- ]?clean.*station|all[- ]in[- ]one station|base station|dock|omni/i, "Auto-empty station"], [/mop/i, "Vacuum + mop"]], "Vacuum only"],
  [/stick vacuum/i, [[/wet[- ]?(and|&|-)?[- ]?dry|wet dry|floor washer|hydro/i, "Wet and dry"], [/cordless|battery|rechargeable/i, "Cordless"], [/corded|handheld/i, "Corded or handheld"]], "Other vacuums"],
  [/floor washer/i, [[/drum|canister|wet[- ]?(and|&)?[- ]?dry vacuum/i, "Drum wet-dry vacuum"], [/floor washer|cordless|self[- ]clean/i, "Cordless floor washer"]], "Other"],
  [/water purifier/i, [[/gravity|non[- ]electric/i, "Gravity (no power)"], [/\bro\b.*\buv\b|\bro\s*\+|\bro\b/i, "RO"], [/\buv\b/i, "UV only"], [/\buf\b/i, "UF"], [/filter|cartridge|tank/i, "Filters and parts"]], "Other"],
  [/air purifier/i, [[/\bcar\b/i, "Car"], [/wearable|necklace|personal/i, "Wearable"]], "Room purifier"],
  [/dehumidifier/i, [[/absorb|moisture|bag|silica|pack of/i, "Moisture absorber bags"]], "Dehumidifier machine"],
  [/air conditioner/i, [[/window/i, "Window"], [/portable/i, "Portable"]], "Split"],
  [/air cooler/i, [[/usb|mini|portable.*personal|table/i, "Mini or USB"], [/desert/i, "Desert"], [/tower/i, "Tower"], [/personal/i, "Personal"]], "Room cooler"],
  [/ceiling fan/i, [[/bldc|energy saving.*remote|brushless|5 star/i, "BLDC"], [/high speed|decorative|designer/i, "Ordinary"]], "Ordinary"],
  [/geyser|water heater/i, [[/immersion|rod/i, "Immersion rod"], [/instant|3\s*l(itre)?\b|1\s*l(itre)?\b/i, "Instant"], [/storage|10\s*l|15\s*l|25\s*l|\d{2}\s*litre/i, "Storage"]], "Other"],
  [/mixer|juicer/i, [[/hand blender|immersion/i, "Hand blender"], [/juicer mixer|jmg/i, "Juicer mixer grinder"], [/juicer|cold press|slow/i, "Juicer"], [/food processor/i, "Food processor"], [/mixer|grinder/i, "Mixer grinder"]], "Other"],
  [/air fryer/i, [[/oven|otg|window|digital.*1[0-9]\s*l/i, "Oven-style"], [/dual|2 basket|two basket/i, "Dual basket"]], "Single basket"],
  [/coffee/i, [[/bean to cup|fully automatic|grinder built/i, "Bean to cup"], [/capsule|pod|nespresso|dolce/i, "Capsule"], [/espresso|cappuccino|latte/i, "Espresso"], [/drip|filter coffee|french press|cold brew/i, "Drip or filter"], [/grinder/i, "Grinder"]], "Other"],
  [/dishwasher/i, [[/countertop|table ?top|portable|compact/i, "Countertop"], [/built[- ]?in|integrated/i, "Built-in"]], "Free-standing"],
  [/microwave|otg/i, [[/otg|oven toaster/i, "OTG"], [/convection/i, "Convection microwave"], [/grill/i, "Grill microwave"], [/solo/i, "Solo microwave"]], "Other microwave"],
  [/chimney|hob/i, [[/hob|cooktop|burner|gas stove/i, "Hob or cooktop"], [/filterless|auto[- ]?clean/i, "Auto-clean chimney"], [/chimney/i, "Chimney"]], "Other"],
  [/refrigerator/i, [[/side[- ]by[- ]side/i, "Side by side"], [/french|multi[- ]door|triple|3 door|4 door/i, "Multi-door"], [/double[- ]door|frost free|2 star|3 star/i, "Double door"], [/single[- ]door|direct cool/i, "Single door"], [/mini|compact|bar/i, "Mini"]], "Other"],
  [/washing machine/i, [[/dryer|washer dryer/i, "Washer dryer"], [/front[- ]?load/i, "Front load"], [/semi[- ]?automatic|twin tub/i, "Semi-automatic"], [/top[- ]?load/i, "Top load"], [/mini|portable|bucket/i, "Mini or portable"]], "Other"],
  [/smart \/ multi cooker|cooker/i, [[/thermomix|cooking robot|all[- ]in[- ]one|chef magic/i, "Cooking robot"], [/rice cooker/i, "Rice cooker"], [/pressure/i, "Electric pressure cooker"], [/multi|kettle|cook/i, "Multi cooker"]], "Other"],
  [/television/i, [[/\b(85|86|98|100)\b.*inch|\b(85|86|98|100)\s*("|inch|in\b)|\(8[56]\)|\(98\)/i, "85 inch and up"], [/\b(65|70|75|77)\b.*inch|\b(65|70|75|77)\s*("|inch|in\b)|\((65|70|75|77)\)/i, "65-77 inch"], [/\b(50|55|58)\b.*inch|\b(50|55|58)\s*("|inch|in\b)|\((50|55|58)\)/i, "50-58 inch"], [/\b(40|42|43)\b.*inch|\b(40|42|43)\s*("|inch|in\b)|\((40|42|43)\)/i, "40-43 inch"], [/\b(24|32)\b.*inch|\b(24|32)\s*("|inch|in\b)|\((24|32)\)/i, "32 inch and under"]], "Other size"],
  [/projector/i, [[/4k|2160/i, "4K"], [/1080|full hd|fhd/i, "Full HD"], [/720|hd/i, "HD"]], "Other"],
  [/soundbar|home theatre/i, [[/home theatre|home theater|5\.1|7\.1/i, "Home theatre"], [/party|trolley/i, "Party speaker"], [/soundbar/i, "Soundbar"]], "Other"],
  [/smartphone/i, [[/iphone/i, "iPhone"], [/galaxy s|fold|flip|pixel|nothing phone|oneplus \d+\b(?! ?r)/i, "Flagship Android"], [/5g/i, "5G Android"]], "Other Android"],
  [/tablet/i, [[/ipad/i, "iPad"], [/kids/i, "Kids tablet"], [/tab|pad/i, "Android tablet"]], "Other"],
  [/laptop/i, [[/macbook/i, "MacBook"], [/gaming|rtx|geforce/i, "Gaming"], [/chromebook/i, "Chromebook"], [/i7|i9|ultra 7|ultra 9|ryzen 7|ryzen 9/i, "High performance"], [/i3|i5|ryzen 3|ryzen 5|celeron|athlon/i, "Everyday"]], "Other"],
  [/smartwatch|fitness band/i, [[/band|tracker|ring/i, "Band or ring"], [/apple watch|galaxy watch|pixel watch|amoled.*gps|garmin/i, "Premium watch"]], "Smartwatch"],
  [/earbuds|headphone/i, [[/neckband/i, "Neckband"], [/over[- ]ear|on[- ]ear|headphones?(?!.*earbuds)/i, "Headphones"], [/wired|3\.5/i, "Wired"], [/tws|earbuds|buds|airpods/i, "TWS earbuds"]], "Other"],
  [/speaker/i, [[/echo|alexa|google home|nest|smart speaker/i, "Smart speaker"], [/party|trolley/i, "Party speaker"]], "Bluetooth speaker"],
  [/security camera|doorbell/i, [[/doorbell/i, "Video doorbell"], [/dash ?cam/i, "Dash cam"], [/outdoor|bullet|4g|solar/i, "Outdoor"], [/indoor|360|pan|tilt/i, "Indoor"]], "Other"],
  [/camera/i, [[/action|gopro|insta360|osmo/i, "Action"], [/instant|instax/i, "Instant"], [/mirrorless|dslr|eos|alpha|lumix|z\s?\d/i, "Mirrorless or DSLR"], [/vlog|compact|point/i, "Compact"]], "Other"],
  [/gaming console/i, [[/ps5|playstation/i, "PlayStation"], [/xbox/i, "Xbox"], [/switch|nintendo/i, "Nintendo"], [/handheld|retro|video game/i, "Handheld or retro"], [/controller/i, "Controllers"]], "Other"],
  [/hair dryer/i, [[/straighten/i, "Straightener"], [/curl/i, "Curler"], [/airwrap|multi[- ]?styler|styler|brush/i, "Styler or hot brush"], [/dryer/i, "Hair dryer"]], "Other"],
  [/trimmer|shaver/i, [[/shaver|razor/i, "Shaver"], [/grooming kit|multi[- ]?groom/i, "Grooming kit"], [/epilator|body|women/i, "Women and body"], [/trimmer|clipper/i, "Trimmer"]], "Other"],
  [/massag/i, [[/chair|recliner|sofa/i, "Massage chair"], [/gun|percussion/i, "Massage gun"], [/foot|leg|calf/i, "Foot and leg"], [/neck|shoulder|back|cushion|pillow/i, "Neck and back"], [/eye|head|scalp/i, "Eye and head"]], "Other"],
  [/door lock/i, [[/attendance|time|scanner|reader|usb fingerprint/i, "Biometric devices (not locks)"], [/smart|digital|fingerprint|lock/i, "Smart lock"]], "Other"],
  [/fitness|treadmill/i, [[/walking pad|under desk/i, "Walking pad"], [/treadmill/i, "Treadmill"], [/cycle|bike|spin/i, "Exercise bike"], [/dumbbell|weight|bench|kettlebell/i, "Weights"]], "Other"],
];

export function subtypeOf(category: string, title: string): string {
  if (/air conditioner/i.test(category) && !/window|portable/i.test(title)) {
    const ton = Number(/(\d(?:\.\d+)?)\s*-?\s*ton/i.exec(title)?.[1]);
    if (ton) return ton < 1.2 ? "Split 1 ton" : ton < 1.75 ? "Split 1.5 ton" : "Split 2 ton";
  }
  const row = SUBTYPES.find(([re]) => re.test(category));
  if (!row) return "All";
  return row[1].find(([re]) => re.test(title))?.[1] ?? row[2];
}

/* ---------------- one category on one marketplace ---------------- */

function shares(ps: Product[], key: (p: Product) => string, cap = 8): Share[] {
  const total = ps.reduce((s, p) => s + p.demand, 0) || 1;
  const m = new Map<string, Product[]>();
  for (const p of ps) { const k = key(p); m.set(k, [...(m.get(k) ?? []), p]); }
  const rows = [...m.entries()].map(([label, xs]) => ({ label, share: xs.reduce((s, p) => s + p.demand, 0) / total, n: xs.length, median: median(xs.map((x) => x.price)) }))
    .sort((a, b) => b.share - a.share || b.n - a.n);
  if (rows.length <= cap) return rows;
  const rest = rows.slice(cap - 1);
  return [...rows.slice(0, cap - 1), { label: `Others (${rest.length})`, share: rest.reduce((s, r) => s + r.share, 0), n: rest.reduce((s, r) => s + r.n, 0), median: null }];
}

export function median(xs: Array<number | null>): number | null {
  const v = xs.filter((x): x is number => x != null && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 8).join(" ");

/** Merge the best-seller and search rows of one marketplace into one product each. */
export function dedupe(items: RawItem[]): RawItem[] {
  const m = new Map<string, RawItem>();
  for (const it of items) {
    if (!it.title) continue;
    const k = it.asin || it.pid || norm(it.title);
    const had = m.get(k);
    if (!had) { m.set(k, { ...it }); continue; }
    had.rank = Math.min(had.rank, it.rank);
    had.bought_n = Math.max(had.bought_n ?? 0, it.bought_n ?? 0) || had.bought_n || it.bought_n || null;
    had.ratings = Math.max(had.ratings ?? 0, it.ratings ?? 0) || null;
    had.price = had.price ?? it.price; had.mrp = had.mrp ?? it.mrp; had.rating = had.rating ?? it.rating;
  }
  return [...m.values()];
}

/** Flipkart pools ratings across a product family (colours, storage, models): keep the best-ranked one per pool. */
export function oneEachFamily(items: RawItem[]): RawItem[] {
  const seen = new Set<string>();
  return [...items].sort((a, b) => a.rank - b.rank).filter((i) => {
    if (!i.ratings || i.ratings < 50) return true;
    const k = `${brandName(i.brand, i.title)}|${i.ratings}|${i.rating ?? ""}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function cutFor(market: Market, category: string, raw: RawCategory, bands: Band[]): MarketCut {
  const all = market === "flipkart" ? oneEachFamily(dedupe(raw.items)) : dedupe(raw.items);
  const items = all.filter((i) => fits(category, i.title));
  const withBought = items.filter((i) => (i.bought_n ?? 0) > 0).length;
  const withRatings = items.filter((i) => (i.ratings ?? 0) > 0).length;
  const signal: Signal = market === "amazon" && withBought >= 5 ? "bought" : withRatings >= 5 ? "ratings" : "rank";
  const demandOf = (i: RawItem) => (signal === "bought" ? i.bought_n ?? 0 : signal === "ratings" ? i.ratings ?? 0 : 1 / Math.max(1, i.rank));
  const products: Product[] = items.map((i) => ({
    market, title: i.title, brand: brandName(i.brand, i.title), price: i.price ?? null, mrp: i.mrp ?? null, rating: i.rating ?? null,
    ratings: i.ratings ?? null, bought: i.bought_n ?? null, rank: i.rank, subtype: subtypeOf(category, i.title), band: bandOf(bands, i.price ?? null),
    demand: demandOf(i), share: 0, url: market === "amazon" && i.asin ? `https://www.amazon.in/dp/${i.asin}` : null,
  }));
  const total = products.reduce((s, p) => s + p.demand, 0) || 1;
  for (const p of products) p.share = p.demand / total;
  products.sort((a, b) => b.demand - a.demand || a.rank - b.rank);
  const top = Math.max(1, Math.ceil(products.length * 0.2));
  const units = signal === "bought" ? products.reduce((s, p) => s + (p.bought ?? 0), 0) : null;
  const value = signal === "bought" ? products.reduce((s, p) => s + (p.bought ?? 0) * (p.price ?? 0), 0) : null;
  return {
    market, signal, products: products.slice(0, 40), count: products.length, left: all.length - items.length, units, value,
    median: median(products.map((p) => p.price)), ratings: products.reduce((s, p) => s + (p.ratings ?? 0), 0),
    brands: shares(products, (p) => p.brand),
    bands: bands.map((b, i) => { const xs = products.filter((p) => p.band === i); return { label: b.label, share: xs.reduce((s, p) => s + p.share, 0), n: xs.length, median: median(xs.map((x) => x.price)) }; }),
    subtypes: shares(products, (p) => p.subtype),
    pareto: { top, count: products.length, share: products.slice(0, top).reduce((s, p) => s + p.share, 0) },
    note: raw.note ?? "",
  };
}

/** Average the two marketplaces' shares (each already adds to 100%). */
function blend(a: Share[] | undefined, b: Share[] | undefined): Share[] {
  const lists = [a, b].filter((x): x is Share[] => !!x?.length);
  if (!lists.length) return [];
  const m = new Map<string, Share>();
  for (const l of lists) for (const s of l) {
    if (s.label.startsWith("Others (")) continue;
    const had = m.get(s.label) ?? { label: s.label, share: 0, n: 0, median: s.median };
    had.share += s.share / lists.length; had.n += s.n; m.set(s.label, had);
  }
  return [...m.values()].sort((x, y) => y.share - x.share);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
function upTo(list: Share[], goal: number, max: number): { names: string[]; share: number } {
  const names: string[] = []; let share = 0;
  for (const s of list) { if (share >= goal || names.length >= max) break; names.push(s.label); share += s.share; }
  return { names, share };
}
const join = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "What to stock": brands, price bands and types that cover most of what people buy, and the hero products. */
export function planFor(c: Omit<ShelfCategory, "plan">): string[] {
  const out: string[] = [];
  const b = upTo(c.both.brands, 0.75, 6);
  if (b.names.length) out.push(`Brands: ${join(b.names)} cover ${pct(b.share)} of demand.`);
  const t = upTo(c.both.subtypes.filter((s) => s.label !== "All"), 0.7, 3);
  if (t.names.length && c.both.subtypes.length > 1) out.push(`Types: ${join(t.names)} (${pct(t.share)}).`);
  const bands = c.both.bands.filter((x) => x.n > 0);
  if (bands.length > 1) {
    const best = [...bands].sort((x, y) => y.share - x.share)[0];
    const top = c.bands[c.bands.length - 1];
    const prem = c.both.bands.find((x) => x.label === top.label);
    out.push(`Price: most buying is at ${best.label} (${pct(best.share)}).${prem && prem.label !== best.label ? ` ${prem.label} takes ${pct(prem.share)}: the demo-led end.` : ""}`);
  }
  if (c.heroes.length) out.push(`Hero products: ${c.heroes.slice(0, 3).map((h) => short(h.title)).join("; ")}.`);
  return out;
}
export const short = (t: string) => t.replace(/\s*[\(\[|,].*$/, "").split(/\s+/).slice(0, 7).join(" ");

export function buildShelf(raws: RawShelf[]): ShelfView {
  const am = raws.find((r) => r.market === "amazon");
  const fk = raws.find((r) => r.market === "flipkart");
  const names = [...new Set([...(am?.categories ?? []), ...(fk?.categories ?? [])].map((c) => c.category))];
  const categories: ShelfCategory[] = names.map((name) => {
    const a = am?.categories.find((c) => c.category === name);
    const f = fk?.categories.find((c) => c.category === name);
    const prices = [...(a?.items ?? []), ...(f?.items ?? [])].filter((i) => fits(name, i.title)).map((i) => i.price ?? 0);
    const bands = makeBands(prices);
    const amazon = a?.items.length ? cutFor("amazon", name, a, bands) : null;
    const flipkart = f?.items.length ? cutFor("flipkart", name, f, bands) : null;
    const both = { brands: blend(amazon?.brands, flipkart?.brands), bands: bands.map((bd) => { const l = [amazon, flipkart].filter((x): x is MarketCut => !!x); const s = l.map((x) => x.bands.find((y) => y.label === bd.label)); return { label: bd.label, share: s.reduce((t, y) => t + (y?.share ?? 0), 0) / (l.length || 1), n: s.reduce((t, y) => t + (y?.n ?? 0), 0), median: null }; }), subtypes: blend(amazon?.subtypes, flipkart?.subtypes) };
    const heroes = [...(amazon?.products ?? []), ...(flipkart?.products ?? [])].sort((x, y) => y.share - x.share).filter((p, i, xs) => xs.findIndex((q) => norm(q.title) === norm(p.title)) === i).slice(0, 5);
    const base = { name, bands, amazon, flipkart, both, heroes };
    return { ...base, plan: planFor(base) };
  });
  // Brands across categories: Amazon's bought-last-month value where we have it.
  const bm = new Map<string, { brand: string; value: number; categories: number; leads: number }>();
  for (const c of categories) {
    const seen = new Set<string>();
    for (const p of c.amazon?.signal === "bought" ? c.amazon.products : []) {
      const had = bm.get(p.brand) ?? { brand: p.brand, value: 0, categories: 0, leads: 0 };
      had.value += (p.bought ?? 0) * (p.price ?? 0);
      if (!seen.has(p.brand)) { had.categories += 1; seen.add(p.brand); }
      bm.set(p.brand, had);
    }
    const lead = c.both.brands[0]?.label;
    if (lead) { const had = bm.get(lead) ?? { brand: lead, value: 0, categories: 1, leads: 0 }; had.leads += 1; bm.set(lead, had); }
  }
  return {
    readAt: { amazon: am?.readAt ?? null, flipkart: fk?.readAt ?? null }, where: { amazon: am?.where ?? null, flipkart: fk?.where ?? null },
    categories, brands: [...bm.values()].sort((x, y) => y.value - x.value || y.leads - x.leads).slice(0, 30),
  };
}
