// Is this listing on another shop the same product as ours? Pure functions, no network.
// A model code found in both titles is "exact". Without one, every name part, size and variant word must agree: "likely".
// Anything less certain is "check": shown to a person and never counted in the totals.

export type Level = "exact" | "likely" | "check";
export type Own = { sku: string; name: string; brand: string; url: string; price: number; mrp: number | null; inStock: boolean; /** Which size this price is for ("8GB RAM + 256GB"), when the page sells several. */ size?: string; /** The page has several prices and does not say what they are for. */ unsure?: boolean; image?: string; category?: string };
export type Listing = { title: string; price: number; mrp?: number | null; url: string; inStock?: boolean };
export type Match = Listing & { level: Level; why: string };

const UNIT = /^\d+(\.\d+)?(l|ltr|litres?|kg|g|w|kw|watts?|mm|cm|m|gb|tb|mb|pa|kpa|inch|in|hz|mah|mp|ton|tr|v|db|stars?|k|stages?|hours?|hrs?|h|rpm|bar|burners?|speed|sqft|channel|ch|pcs?|years?|yr|x|d|p|nits|minutes?|mins?|layers?|modes?|place|psi|ml|m3h|m3|aw)$/;
const CHIP = /^(i[3579]\d{3,5}[a-z]{0,2}|\d{3,5}(h|u|hx|hs|p|k|g\d)|rtx\d+|n\d{3}|r[3579]\d{4}[a-z]*|h13|h14|ac\d{3,4}|ipx?\d+|mil\d+)$/;
const VARIANT = new Set(["pro", "max", "plus", "ultra", "lite", "mini", "fe", "se", "prime", "neo", "ce", "fold", "flip", "edge", "xl", "slim", "complete", "classic", "combo", "ii", "iii", "power", "turbo", "photographer"]);
const FILLER = new Set("with and for the of in a an to by up at on from new smart fully automatic built series men mens women womens watch dial strap wireless home use black white silver red blue grey gray green gold".split(" "));
const ACCESSORY = /\b(case|cover|refill|replacement|spare|compatible with|suitable for|tempered|screen (guard|protector)|protector|dust bags?|mop pads?|side brush|strap for|stand for|filter for|cartridge|adapter|skin|pouch|trolley|charger for)\b/i;
const USED = /\b(refurbished|renewed|pre-?owned|used|open box|unboxed)\b/i;
const BRAND_ALIAS: Record<string, string[]> = { xiaomi: ["xiaomi", "mi", "redmi", "mijia"], "a o smith": ["ao smith", "a o smith", "aosmith"], aquaguard: ["aquaguard", "eureka forbes"], "eureka forbes": ["aquaguard", "eureka forbes"] };

/** A scan compares every product with thousands of titles, so each title is worked out once. */
function once<T>(work: (s: string) => T): (s: string) => T {
  const seen = new Map<string, T>();
  return (s) => {
    let v = seen.get(s);
    if (v === undefined) { if (seen.size > 50_000) seen.clear(); v = work(s); seen.set(s, v); }
    return v;
  };
}
const plain = once((s: string) => s.toLowerCase().replace(/ultra[- ]?hd/g, "uhd").replace(/([a-z]{2}|[a-z]\d{1,3})\+(?![a-z0-9])/g, (m, w: string) => (/hd$|r10$/.test(w) ? w : `${w} plus`)).replace(/[’'"]/g, "").replace(/[³]/g, "3").replace(/(\d),(\d{3})/g, "$1$2"));
/** Names in capitals ("OV 81 ZN SCN"): short codes that tell two models apart. */
const COMMON_CAPS = new Set("RO UV UF TV LED OLED QLED ANC AI HEPA SCMT HD UHD FHD PC GPS LTE USB BT TWS ENC RAM SSD HDD GB TB WI FI MM CM KG BLDC AC DC RGB ASUS TUF ROG OPPO POCO LG JBL HP MSI TCL AGARO ECOVACS IQOO BRAVIA BOSCH SONY KAFF PHILIPS AMOLED UVC TDS OTG SMART PRO MAX NEW KENT AO".split(" "));
const capitals = (s: string) => (s.match(/\b[A-Z]{2,8}\b/g) ?? []).filter((w) => !COMMON_CAPS.has(w)).map((w) => w.toLowerCase());
const TYPE_WORD = /^(robot(ic)?|vacuum|cleaner|mop|cordless|wireless|wired|laptop|notebook|gaming|air|water|purifier|electric|digital|true|earbuds?|headphones?|soundbar|speaker|smartphone|phone|mobile|tablet|tv|television|google|trimmer|shaver|fryer|oven|grill|with|ro|uv|5g|4g|4k|qled|oled|led|inch|gb|bluetooth|tws|portable|stick|wet|handheld|automatic|front|top|single|double|frost|direct|refrigerator|juicer|cold|mixer|grinder|cooker|chimney)$/;
/** Makers whose next letter is another model: FA506NCG-HN443W has no Office, ...HN443WS has. */
const STRICT_CODE = /asus|kaff|^hp$|lenovo|dell|acer|msi/i;

/** Joins a number to its unit ("256 GB" -> "256gb") so sizes are one word. */
const joinUnits = (s: string) => s.replace(/(\d)\s*-?\s*(gb|tb|kg|litres?|ltr|l|inch|cm|mm|w|watts?|ton|star|stage|kpa|pa|hz|mah|db|channel|burner|mp|hours?)\b/g, "$1$2");
export const words: (s: string) => string[] = once((s) => joinUnits(plain(s)).replace(/[^a-z0-9.]+/g, " ").split(" ").map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean));
export const squash = once((s: string) => plain(s).replace(/[^a-z0-9]/g, ""));

/** An address loses its decimal points: "6-5-litres" is 6.5 litres. */
const unslug = (slug: string) => slug.replace(/(\d+)-(\d)-(?=(l|litres?|ltrs?|kg|inch|cm|ton)\b)/g, "$1.$2 ").replace(/-/g, " ");

/** Our own page address carries storage, RAM and colour that the name leaves out. It is cut at 80 letters, so a half word is dropped. */
export function fullText(own: Pick<Own, "name" | "url" | "size">): string {
  if (own.size) return `${own.name} | ${own.size}`; // the address names one size, this price may be for another
  const slug = (own.url.split("?")[0].split("/").pop() ?? "").split("-");
  if (slug.join("-").length >= 78) slug.pop();
  return `${own.name} | ${unslug(slug.join("-"))}`;
}

/** Maker's model codes: letters and digits together, long enough to be unique (FHP1412Z5O, NN-ST266BFDG, MG7707/15). */
export const modelCodes: (name: string) => string[] = once((name) => {
  const out = new Set<string>();
  for (const raw of plain(name).replace(/[|,()[\]:;]+/g, " ").split(/\s+/)) {
    const t = raw.replace(/[^a-z0-9]/g, "");
    if (t.length < 5 || !/[a-z]/.test(t) || !/\d/.test(t)) continue;
    if (UNIT.test(t) || CHIP.test(t) || /^\d+(in|x)\d+(p|px|hz)?$/.test(t) || /^\d+(st|nd|rd|th)$/.test(t) || /^gen\d+$/.test(t)) continue;
    if (/^(core)?i[3579]/.test(t) && /\d{4}/.test(t)) continue;
    if (/^[a-z]+\d{1,2}$/.test(t) && !/[-/]/.test(raw)) continue; // "vivobook16", "watch9": a name, not a code
    out.add(t);
  }
  return [...out];
});

export type Specs = { gb?: number[]; litres?: number; kg?: number; inch?: number; ton?: number; star?: number; mm?: number; jars?: number };
export const specs: (text: string) => Specs = once((text) => {
  const s = joinUnits(plain(text));
  const one = (re: RegExp) => { const m = re.exec(s); return m ? Number(m[1]) : undefined; };
  const gb = [...s.matchAll(/(\d+)(gb|tb)\b/g)].map((m) => Number(m[1]) * (m[2] === "tb" ? 1024 : 1)).sort((a, b) => a - b);
  const cm = one(/(\d+(?:\.\d+)?)cm\b/);
  const inch = one(/(\d+(?:\.\d+)?)inch\b/) ?? (cm && cm > 60 && /\btv\b|television|bravia|qled|oled/.test(s) ? Math.round(cm / 2.54) : undefined);
  return { gb: gb.length ? [...new Set(gb)] : undefined, litres: one(/(\d+(?:\.\d+)?)(?:l|ltr|litres?)\b(?!\/)/), kg: one(/(\d+(?:\.\d+)?)kg\b/), inch, ton: one(/(\d+(?:\.\d+)?)ton\b/), star: one(/\b([1-5])star\b/), jars: one(/\b(\d)\s?jars?\b/), mm: one(/\b(3[6-9]|4\d|5[0-2])\s?mm\b/) };
});

/** Only the sizes that were found, so a title's sizes can override the address's. */
const stated = (s: Specs): Specs => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined));

const CELLULAR = /cellular|\blte\b|\besim\b/;
const SIZE_WORD: Record<string, string> = { kg: "weight", inch: "screen size", star: "star rating", ton: "capacity", litres: "capacity", mm: "size" };

/** The first size both shops state and disagree on. */
export function specConflict(a: Specs, b: Specs): string | null {
  if (a.gb && b.gb && !a.gb.every((x) => b.gb!.includes(x)) && !b.gb.every((x) => a.gb!.includes(x))) return "storage";
  for (const k of ["litres", "kg", "inch", "ton", "star", "mm", "jars"] as const) {
    const x = a[k], y = b[k];
    if (x != null && y != null && Math.abs(x - y) > (k === "inch" ? 0.6 : 0.05)) return k;
  }
  return null;
}

/** The part of our name that says what the thing is: the first piece, or more when the pieces are short ("LG | 12 kg | Front Load ..."). */
export const headline: (name: string) => string = once((name) => {
  const out: string[] = [];
  for (const piece of name.split("|").map((s) => s.trim()).filter(Boolean)) {
    out.push(piece);
    if (words(out.join(" ")).filter((w) => !UNIT.test(w)).length >= 4) break;
  }
  return out.join(" ");
});
/** The model codes in our name; when the name has none, the ones in our page address. */
export const ownCodes = (own: Pick<Own, "name" | "url" | "size">): string[] => { const c = modelCodes(own.name); return c.length ? c : modelCodes(fullText(own)); };
/** Single words plus neighbours joined, so "Bar 1000 MK2" also holds "1000mk2" but "N6x" never holds "N6". */
const sets = new WeakMap<string[], Set<string>>();
const wordSet = (ws: string[]): Set<string> => { let v = sets.get(ws); if (!v) { v = new Set([...ws, ...ws.slice(1).map((w, i) => ws[i] + w)]); sets.set(ws, v); } return v; };

const variants = (ws: string[]) => new Set(ws.filter((w) => VARIANT.has(w)));
/** Numbers that count something ("4 Brass Burner", "2000 Series", "12 Place") do not name a product. */
const COUNTED = /\b\d+(\.\d+)?[\s-]*(?=(brass|burners?|cook|preset|jars?|place|stage|slices?|speed|doors?|modes?|channel|layer|programs?|pieces?|pcs|blades?|nozzles?|star)\b)|\b\d000(?=[\s-]*series\b)|\b\d+[\s-]*in[\s-]*\d+\b|\b\d+\.\d+\b/gi;
/** Short name parts with a digit: L50, T50s, X11, 17, HD08. Every one must be on the other listing. */
export const nameParts: (name: string) => string[] = once((name) => {
  const first = headline(name).replace(COUNTED, " ");
  return [...new Set(words(first).filter((w) => /\d/.test(w) && !UNIT.test(w) && !CHIP.test(w) && w !== "5g" && w !== "4g" && w !== "4k" && !/^i[3579]$/.test(w) && !/^\d+in\d+$/.test(w)))];
});

export function brandAgrees(brand: string, title: string): boolean {
  const key = plain(brand).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const t = ` ${plain(title).replace(/[^a-z0-9]+/g, " ")} `;
  return (BRAND_ALIAS[key] ?? [key]).some((b) => t.includes(` ${b} `));
}

/** The words in a listing's address: often the full title when the page shows it cut short. */
export const addressWords: (url: string) => string = once((url) => {
  const path = url.split("?")[0];
  const part = /\/([^/]+)\/p\/itm/.exec(path)?.[1] ?? path.split("/").filter(Boolean).pop() ?? "";
  try { return unslug(decodeURIComponent(part)); } catch { return unslug(part); }
});

/** "i5-1334U" against "i3 13th Gen 1305U". */
function chipsDiffer(a: string, b: string): boolean {
  const core = (s: string) => /\bi([3579])\b/.exec(plain(s))?.[1], chip = (s: string) => /\b(?:i[3579][- ])?(\d{4,5}(?:hx|hs|h|u|p))\b/.exec(plain(s))?.[1];
  const ca = core(a), cb = core(b), ha = chip(a), hb = chip(b);
  return !!((ca && cb && ca !== cb) || (ha && hb && ha !== hb));
}
/** The code is there, but as part of a longer one, or next to another version name. */
function codeDiffers(own: Own, code: string, theirs: string, flat: string): boolean {
  if (chipsDiffer(own.name, theirs)) return true;
  // "A324-53" is one laptop body sold with several processors.
  const chip = /\b(?:i[3579][- ])?(\d{3,5}(?:hx|hs|h|u|v|p))\b/.exec(plain(own.name))?.[1];
  if (/laptop|notebook/i.test(own.name) && code.length < 10 && !(chip && flat.includes(chip))) return true;
  if (STRICT_CODE.test(own.brand)) {
    const ends = [...flat.matchAll(new RegExp(`${code}(ai|s|ws|in|p|x|g|q)`, "g"))].length;
    if (ends) return true;
  }
  const qled = (t: string) => /\b(qled|oled|qned)\b/i.test(t);
  if (qled(theirs) !== qled(own.name) && /\btv\b/i.test(own.name)) return true;
  if (code.length > 6) return false;
  const a = variants(words(fullText(own))), b = variants(words(theirs));
  return [...a].some((v) => !b.has(v)) || [...b].some((v) => !a.has(v));
}

export function judge(own: Own, item: Listing): Match | null {
  const theirs = `${item.title} ${addressWords(item.url)}`;
  if (!item.price || item.price <= 0 || !brandAgrees(own.brand, theirs)) return null;
  if (USED.test(theirs) || (ACCESSORY.test(item.title) && !ACCESSORY.test(own.name))) return null;
  const done = (sure: Level, why: string): Match | null => {
    const level = own.unsure ? "check" : sure;
    const r = item.price / own.price;
    // Without the maker's code a big gap is more likely another model, or a reseller's price.
    if (level === "likely" ? r >= 0.75 && r <= 1.35 : r >= 0.5 && r <= 2) return { ...item, level, why: own.unsure && sure !== "check" ? "Name agrees, but our own colours or styles have different prices" : why };
    return level === "check" ? null : { ...item, level: "check", why: `${why}, but the price is far off` };
  };
  const text = fullText(own);
  const flat = squash(theirs);
  const clash = specConflict({ ...specs(text), ...stated(specs(own.name)) }, { ...specs(theirs), ...stated(specs(item.title)) });
  const codes = ownCodes(own);
  const code = codes.find((c) => flat.includes(c));
  if (code) return clash ? done("check", `Model ${code.toUpperCase()} matches, ${SIZE_WORD[clash] ?? clash} differs`) : codeDiffers(own, code, theirs, flat) ? done("check", `Model ${code.toUpperCase()} looks the same, compare the last letters`) : done("exact", `Model ${code.toUpperCase()}`);
  if (clash) return null;
  if (CELLULAR.test(plain(text)) && !CELLULAR.test(plain(theirs))) return null;

  const ours = words(headline(own.name)), them = words(theirs), set = wordSet(them);
  const parts = nameParts(own.name);
  // A bare number must follow the same word: "Blender Pro 2" is not "Blender Pro ... 2 jars".
  const before = (p: string) => ours[ours.indexOf(p) - 1];
  const inTitle = new Set(item.title.split(/[|(),]/).flatMap((s) => [...wordSet(words(s))]));
  if (!parts.every((p) => set.has(p) && (!/^\d{1,2}$/.test(p) || !before(p) || inTitle.has(before(p) + p)))) return null;
  // A size we call by a model name ("CTS 58 4B") has to be named there too.
  if (!words(own.size ?? "").filter((w) => /\d/.test(w) && !UNIT.test(w)).every((w) => set.has(w))) return null;
  const net = (s: string) => /\b([45])g\b/.exec(plain(s))?.[1], ourNet = net(own.name), theirNet = net(theirs);
  if (ourNet && theirNet && ourNet !== theirNet) return null;
  // Tablets and watches come with or without a SIM.
  const sim = (s: string) => /\b[45]g\b|cellular|\blte\b/.test(plain(s));
  if (/wi-?fi|gps|bluetooth/i.test(own.size ?? "") && sim(own.size!) !== sim(theirs)) return null;
  const va = variants(words(text)), vb = variants(them);
  if ([...va].some((v) => !vb.has(v)) || [...vb].some((v) => !va.has(v))) return null;
  const brandWords = new Set(words(own.brand));
  const key = ours.filter((w) => !FILLER.has(w) && !brandWords.has(w) && !UNIT.test(w));
  const hit = key.filter((w) => set.has(w)).length / (key.length || 1);
  // We name a model code and they don't show it: could be a sibling model, so a person decides.
  if (codes.length) return hit >= 0.6 ? done("check", "Same description, their model number isn't shown") : null;
  // Our page doesn't say which size it is, theirs comes in several.
  const sized = (s: string) => /\b\d{2}\s?mm\b|\blte\b|cellular/.test(plain(s));
  if ((sized(theirs) && !sized(text)) || (specs(theirs).gb && !specs(text).gb)) return hit >= 0.5 ? done("check", "Our page doesn't say which size this is") : null;
  // Without the maker's code, two laptops of one series can differ in processor, screen or Office.
  if (/laptop|notebook|macbook/i.test(own.name)) return hit >= 0.5 ? done("check", "Same series, compare the processor") : null;
  // A brand that sells a 4G and a 5G phone under one name writes 5G on the 5G one.
  if (ourNet === "5" && !theirNet && !/vivo|iqoo|oneplus|motorola|google|nothing|apple/i.test(own.brand)) return hit >= 0.5 ? done("check", "They don't say if it is the 5G one") : null;
  const watts = /\b\d+w\b/.exec(ours.join(" "))?.[0];
  if (watts && !set.has(watts)) return hit >= 0.6 ? done("check", `They don't say ${watts.toUpperCase()}`) : null;
  // The word after the number is part of the name too: "V8 Cyclone" is not "V8 Absolute".
  const after = ours[Math.max(-1, ...parts.map((p) => ours.lastIndexOf(p))) + 1];
  if (parts.length && after && !FILLER.has(after) && !TYPE_WORD.test(after) && !UNIT.test(after) && !set.has(after)) return hit >= 0.5 ? done("check", `They don't say "${after}"`) : null;
  if (/\bhot\b/.test(plain(own.name)) && !/\bhot\b/.test(plain(theirs))) return done("check", "They don't say it gives hot water");
  if (capitals(headline(own.name)).some((w) => !set.has(w))) return hit >= 0.6 ? done("check", "Part of our model name isn't there") : null;
  // Phones and tablets: any extra word in the name is another model ("X8 Power").
  if (specs(text).gb && specs(theirs).gb) {
    const known = new Set([...words(text), ...brandWords, ...wordSet(ours)]), title = words(item.title.split(/[(|,]/)[0]);
    const extra = title.filter((w) => !known.has(w) && !FILLER.has(w) && !UNIT.test(w) && !["5g", "4g", "tab", "tablet", "galaxy", "wifi", "plus"].includes(w));
    if (extra.length || key.some((w) => !set.has(w))) return hit >= 0.5 ? done("check", extra.length ? `Their name also says "${extra.join(" ")}"` : "Part of our name isn't there") : null;
  }
  // "PRO E12" is a whole family; their title names the exact model.
  if (key.length <= 2 && modelCodes(item.title).length) return done("check", "Our name is short, theirs has a full model number");
  if (parts.length) {
    // Everything up to the number is the range name ("Nord Buds 3"): "Buds Pro 3" is another product.
    const range = key.slice(0, key.indexOf(parts[parts.length - 1]) + 1);
    if (hit >= 0.5 && range.every((w) => set.has(w))) return done("likely", `Name and size agree (${parts.join(", ").toUpperCase()})`);
    return hit >= 0.4 ? done("check", "Number agrees, part of the name is missing") : null;
  }
  return hit >= 0.75 ? done("check", "Similar name, no model number to confirm") : null;
}

const ORDER: Record<Level, number> = { exact: 0, likely: 1, check: 2 };
/** The surest listing; among equally sure ones, in stock first, then the cheapest. */
export function bestMatch(own: Own, items: Listing[]): Match | null {
  return items.map((i) => judge(own, i)).filter((m): m is Match => !!m)
    .sort((a, b) => ORDER[a.level] - ORDER[b.level] || Number(b.inStock !== false) - Number(a.inStock !== false) || a.price - b.price)[0] ?? null;
}

/** What to look for on the other shop: first the model code, then brand and description (many titles leave the code out). */
export function searchesFor(own: Own): string[] {
  const out: string[] = [];
  const code = ownCodes(own)[0];
  const brand = words(own.brand.replace(/\b([A-Za-z])[. ]+(?=[A-Za-z]\b)/g, "$1")); // "A O Smith" -> "ao smith"
  const plainBrand = new Set([...brand, ...words(own.brand)]);
  if (code) {
    const shown = plain(modelCodes(own.name).length ? own.name : fullText(own)).replace(/[|,()[\]:;]+/g, " ").split(/\s+/).find((t) => t.replace(/[^a-z0-9]/g, "") === code) ?? code;
    out.push([...brand, ...words(shown)].join(" "));
  }
  const name = words(headline(own.name)).filter((w) => !plainBrand.has(w) && !["with", "and", "the"].includes(w));
  const gb = words(fullText(own)).filter((w) => /^\d+(gb|tb)$/.test(w) && !name.includes(w));
  out.push([...brand, ...name.slice(0, 7), ...new Set(gb)].join(" "));
  return [...new Set(out)];
}
