// Reads prices out of what each website sends back. Pure functions: tested without the network.

import type { Listing, Own } from "./match";

const text = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** Product pages listed in our own sitemap. */
export const productPages = (sitemap: string): string[] =>
  [...new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.includes("/live/product/")))];

type Ld = { "@type"?: string | string[]; name?: string; category?: string; image?: string | string[]; brand?: string | { name?: string }; offers?: Offer | Offer[] };
type Offer = { price?: string | number; availability?: string };
export type Variant = { sku: string; options: Record<string, string>; price: number; mrp: number | null; inStock: boolean };
export type OwnPage = { url: string; name: string; brand: string; image: string; category: string; price: number | null; inStock: boolean; variants: Variant[] };

/** Our product page: the structured data, plus every colour and size it sells. */
export function ownPage(html: string, url: string): OwnPage | null {
  for (const m of html.matchAll(/<script[^>]{0,200}application\/ld\+json[^>]{0,200}>([\s\S]*?)<\/script>/g)) {
    let data: Ld | Ld[];
    try { data = JSON.parse(m[1]) as Ld | Ld[]; } catch { continue; }
    const p = [data].flat().find((x) => [x?.["@type"]].flat().includes("Product"));
    if (!p?.name) continue;
    const offer = [p.offers].flat()[0], variants = new Map<string, Variant>();
    const plain = html.replaceAll('\\"', '"');
    for (const v of plain.matchAll(/"sku":"([^"]{1,60})","gtin":(?:null|"[^"]*"),"name":(?:null|"[^"]*"),"options":(\{[^{}]*\}),"images":\[[^\]]*\],"price":(\d+(?:\.\d+)?),"mrp":(\d+(?:\.\d+)?|null),"inStock":(true|false)/g)) {
      try { variants.set(v[1], { sku: v[1], options: JSON.parse(v[2].replaceAll("\\\\", "\\")) as Record<string, string>, price: Number(v[3]), mrp: Number(v[4]) || null, inStock: v[5] === "true" }); } catch { /* an odd label: leave that one out */ }
    }
    return {
      url, name: p.name.replace(/\s+/g, " ").trim(), brand: (typeof p.brand === "string" ? p.brand : p.brand?.name) ?? p.name.split(" ")[0],
      image: [p.image].flat()[0] ?? "", category: p.category ?? "", price: Number(offer?.price) || null, inStock: !/OutOfStock/i.test(offer?.availability ?? ""), variants: [...variants.values()],
    };
  }
  return null;
}

/** A page often sells several sizes at several prices: one line per size, at its cheapest colour in stock. */
export function ownsOf(page: OwnPage): Own[] {
  const base = { name: page.name, brand: page.brand, url: page.url, image: page.image || undefined, category: page.category };
  const live = page.variants.filter((v) => v.inStock && v.price > 0);
  if (!page.variants.length) return page.price && page.inStock ? [{ ...base, sku: page.url, price: page.price, mrp: null, inStock: true }] : [];
  const sizes = new Map<string, Variant[]>();
  for (const v of live) {
    const size = Object.entries(v.options).filter(([k]) => !/colou?r|^(band|strap|lens)$/i.test(k)).map(([, x]) => x).join(", ");
    sizes.set(size, [...(sizes.get(size) ?? []), v]);
  }
  return [...sizes].map(([size, all]) => {
    const best = all.reduce((a, b) => (b.price < a.price ? b : a));
    const spread = Math.max(...all.map((v) => v.price)) / best.price;
    return { ...base, sku: best.sku, price: best.price, mrp: best.mrp && best.mrp >= best.price ? best.mrp : null, inStock: true, ...(size ? { size } : {}), // Phones: the lowest colour here against the lowest colour there. Anything else may differ in more than colour.
      ...(spread > 1.1 && !/\d\s?(gb|tb)/i.test(size) ? { unsure: true } : {}) };
  });
}

/** Flipkart keyword pages (/q/...), which its robots.txt leaves open. Class names change often, so this reads shape, not classes. */
export const flipkartPage = (search: string) => `/q/${search.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
export function flipkartListings(html: string): Listing[] {
  const out = new Map<string, Listing>();
  for (const card of html.split(/(?=<div[^>]{0,300}\sdata-id=")/)) {
    const id = /^<div[^>]{0,300}?\sdata-id="([^"]+)"/.exec(card)?.[1];
    if (!id) continue;
    const path = /href="(\/[^"?]+\/p\/itm[^"?]+)/.exec(card)?.[1], pid = /[?;&]pid=([A-Z0-9]{8,24})/.exec(card)?.[1]; // one page holds every size: pid picks the right one
    if (!path || out.has(id)) continue;
    const title = /<a[^>]*\stitle="([^"]+)"/.exec(card)?.[1] ?? /<img[^>]*\salt="([^"]+)"/.exec(card)?.[1] ?? "";
    // A price stands alone in its element: "₹4,150 Off on Exchange" is an offer, not a price.
    const prices = [...card.matchAll(/(?<!--)>\s*₹\s*(?:<!--.*?-->)?\s*([\d,]+)\s*</g)].map((m) => Number(m[1].replace(/,/g, "")));
    if (!prices[0]) continue;
    // Phone titles leave the RAM out; the line below them has it, and it changes the price.
    const name = text(title), ram = /(\d+) GB RAM/.exec(text(card))?.[1];
    out.set(id, { title: ram && !/ram/i.test(name) ? `${name}, ${ram} GB RAM` : name, price: prices[0], mrp: prices[1] && prices[1] > prices[0] ? prices[1] : null, url: `https://www.flipkart.com${path}${pid ? `?pid=${pid}` : ""}`, inStock: !/out of stock|currently unavailable|coming soon/i.test(text(card)) });
  }
  return [...out.values()];
}

/** Vijay Sales' own catalogue, asked for by product number (the numbers are in its sitemap). */
export const vijaySalesQuery = (skus: string[]) => `{products(filter:{sku:{in:[${skus.map((s) => JSON.stringify(s)).join(",")}]}},pageSize:${skus.length}){items{sku name stock_status price_range{minimum_price{final_price{value}}}}}}`;
type VsItem = { sku?: string; name?: string; stock_status?: string; price_range?: { minimum_price?: { final_price?: { value?: number } } } };
export function vijaySalesListings(json: unknown, urlOf: (sku: string) => string | undefined): Listing[] {
  const items = (json as { data?: { products?: { items?: VsItem[] } } } | null)?.data?.products?.items ?? [];
  return items.flatMap((p) => {
    const price = Number(p.price_range?.minimum_price?.final_price?.value), url = p.sku ? urlOf(p.sku) : undefined;
    // "P252427" pages hold every size and show only the lowest price.
    return p.name && url && price > 0 && !/^P/.test(p.sku!) && !/\bP\d{5,}\b/.test(p.name) ? [{ title: text(p.name), price, url, inStock: p.stock_status === "IN_STOCK" }] : [];
  });
}

/** May any crawler open this path? Longest matching rule wins, Allow wins a tie (the robots.txt standard). */
export function robotsAllow(robots: string, path: string): boolean {
  let forUs = false, inAgents = false;
  let best = { len: -1, allow: true };
  for (const raw of robots.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*/, ""));
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2];
    if (key === "user-agent") { forUs = (inAgents && forUs) || value === "*"; inAgents = true; continue; }
    inAgents = false;
    if (!forUs || !value || (key !== "allow" && key !== "disallow")) continue;
    const re = new RegExp(`^${value.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$")}`);
    if (!re.test(path)) continue;
    const allow = key === "allow";
    if (value.length > best.len || (value.length === best.len && allow)) best = { len: value.length, allow };
  }
  return best.allow;
}
