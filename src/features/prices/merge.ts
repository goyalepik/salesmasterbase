// Puts a fresh scan of our site, Flipkart and Vijay Sales into the comparison the page shows. Pure functions only.

import type { Offer, Product, Review, Snapshot } from "./domain";
import { headline, specs, words, type Match, type Own } from "./match";

export type Find = { own: Own; store: "Flipkart" | "Vijay Sales"; match: Match };

const slug = (url: string) => url.split("?")[0].split("/").pop() ?? "";
const most = (n: number[] | undefined) => (n?.length ? Math.max(...n) : null);
/** Storage in GB: how yesterday's phone lines and today's sizes are told apart on one page. */
const storage = (text: string) => most(specs(text).gb);
const idOf = (own: Own) => `${slug(own.url)}${own.size ? `#${own.size}` : ""}`;
/** The same thing sold on two of our pages (one per colour) is one line. */
const same = (name: string, size: string) => `${words(headline(name)).filter((w) => w !== "5g").join("")}|${(specs(size).gb ?? []).join("+") || size.toLowerCase()}`;

const CATEGORY: [string, RegExp][] = [
  ["Personal care", /trimmer|shaver|groom|\bhair\b|epilator|toothbrush|perfume|beauty|makeup|foundation|lipstick/i],
  ["Phones", /smartphone|mobile phone|\bphones?\b|iphone/i], ["Vacuums", /vacuum|robot(ic)? (cleaner|mop)/i], ["Tablets", /tablet|\bipad\b/i], ["Laptops", /laptop|notebook|macbook|vivobook/i],
  ["Watches", /watch/i], ["TVs", /\btv\b|television/i], ["Audio", /earbud|headphone|earphone|speaker|soundbar|subwoofer|headset|\bbuds\b|airpods|neckband/i],
  ["Large appliances", /refrigerator|washing machine|washer|dishwasher|air conditioner|\bfridge\b/i], ["Air and water", /purifier|geyser|water heater|\bfan\b|cooler|heater|humidifier/i],
  ["Kitchen", /fryer|oven|mixer|grinder|cooker|juicer|kettle|toaster|chimney|\bhob\b|stove|cooktop|blender|coffee|microwave|chopper|kitchen|cookware/i],
];
const PHONE_BRAND = /^(samsung|vivo|oppo|realme|redmi|xiaomi|oneplus|motorola|poco|iqoo|nothing|google|infinix|tecno|lava|nokia|honor)$/i;
export const categoryOf = (name: string, given = "", brand = "", size = ""): string => CATEGORY.find(([, re]) => re.test(name))?.[0] ?? ((PHONE_BRAND.test(brand) || /\b5g\b/i.test(name)) && /\d\s?gb/i.test(size) ? (/\b(pad|tab)\b/i.test(name) ? "Tablets" : "Phones") : undefined) ?? CATEGORY.find(([, re]) => re.test(given))?.[0] ?? "Other";

/** "LG | 12 kg | Front Load Washing Machine | FHP1412Z5O" reads better as "LG Front Load Washing Machine" with "12 kg · FHP1412Z5O" under it. */
export function tidy(own: Pick<Own, "name" | "brand" | "size">): { name: string; size: string } {
  const parts = own.name.split("|").map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== own.brand.toLowerCase());
  const main = parts.find((s) => words(s).filter((w) => !/^\d/.test(w)).length >= 2) ?? parts[0] ?? own.name;
  const name = main.toLowerCase().startsWith(own.brand.toLowerCase()) ? main : `${own.brand} ${main}`;
  return { name, size: [...new Set([own.size, ...parts.filter((s) => s !== main && /\d/.test(s) && s.length <= 24)])].filter(Boolean).slice(0, 2).join(" · ") };
}

export function mergeScan(base: Snapshot, owns: Own[], finds: Find[], viewers: (url: string) => number, day: string, catalogue: number): Snapshot {
  const byPage = new Map<string, Own[]>(), byOwn = new Map<string, Find[]>();
  for (const o of owns) byPage.set(slug(o.url), [...(byPage.get(slug(o.url)) ?? []), o]);
  for (const f of finds) byOwn.set(idOf(f.own), [...(byOwn.get(idOf(f.own)) ?? []), f]);
  const sureOffers = (own: Own): Offer[] => (byOwn.get(idOf(own)) ?? []).filter((f) => f.match.level !== "check" && f.match.inStock !== false).map((f) => ({ store: f.store, price: f.match.price, url: f.match.url, on: day }));
  const used = new Set<string>(), taken = new Set<string>(), names = new Set<string>(), products: Product[] = [], reviews: Review[] = [];
  const claim = (p: Product) => { products.push(p); names.add(same(p.name, p.size)); for (const o of p.offers) if (o.on === day) taken.add(`${o.url}@${p.price}`); };
  const ask = (p: Omit<Product, "offers">, own: Own, have: Offer[]) => {
    for (const f of byOwn.get(idOf(own)) ?? []) if (f.match.level === "check" && f.match.inStock !== false && !have.some((o) => o.store === f.store)) reviews.push({ ...p, store: f.store, theirs: f.match.title, theirPrice: f.match.price, theirUrl: f.match.url, why: f.match.why });
  };

  for (const old of base.products) {
    const page = byPage.get(slug(old.url)), want = storage(old.size);
    if (!page) { claim({ ...old, offers: old.offers.map((o) => ({ ...o, on: o.on ?? base.readOn })) }); continue; }
    const fits = page.filter((o) => want === null || (storage(o.size ?? "") ?? want) === want), ram = specs(old.size).gb;
    const own = fits.find((o) => ram && ram.length > 1 && ram.every((x) => specs(o.size ?? "").gb?.includes(x))) ?? (fits.length === 1 || want === null ? fits[0] : undefined);
    if (!own) continue; // that size is no longer in stock on our site
    used.add(idOf(own));
    const now = own.unsure ? old.price : own.price, offers = sureOffers(own);
    const kept = old.offers.filter((o) => !offers.some((n) => n.store === o.store)).map((o) => ({ ...o, on: o.on ?? base.readOn }));
    const p = { ...old, price: now, mrp: own.mrp ?? old.mrp, image: old.image ?? own.image, viewers: old.viewers || viewers(old.url) };
    claim({ ...p, offers: [...kept, ...offers] });
    ask(p, own, [...kept, ...offers]);
  }
  for (const own of [...owns].sort((a, b) => viewers(b.url) - viewers(a.url))) {
    if (used.has(idOf(own))) continue;
    const offers = sureOffers(own), t = tidy(own);
    const p = { id: idOf(own), category: categoryOf(own.name, own.category, own.brand, own.size), brand: own.brand, ...t, image: own.image, url: own.url, price: own.price, mrp: own.mrp, viewers: viewers(own.url) };
    if (names.has(same(p.name, p.size)) || offers.some((o) => taken.has(`${o.url}@${p.price}`))) continue;
    names.add(same(p.name, p.size));
    if (offers.length) claim({ ...p, offers });
    ask(p, own, offers);
  }
  const small = new Map<string, number>();
  for (const p of products) small.set(p.category, (small.get(p.category) ?? 0) + 1);
  const cat = <T extends { category: string }>(p: T): T => ((small.get(p.category) ?? 0) < 4 ? { ...p, category: "Other" } : p);
  return { readOn: day, catalogue, products: products.map(cat), review: reviews.sort((a, b) => b.viewers - a.viewers).slice(0, 400).map(cat) };
}
