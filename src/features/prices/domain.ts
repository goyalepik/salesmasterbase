// Price Difference Analysis: EPIK's website prices next to other shops, for the same product and size on the same day.

export const STORES = ["Amazon", "Flipkart", "Vijay Sales", "Brand store"] as const;
export type Store = (typeof STORES)[number];
/** "Lowest" compares with whichever other shop is cheapest. */
export type Against = "Lowest" | Store;
export type Offer = { store: Store; price: number; url: string; via?: string };
export type Product = { id: string; category: string; brand: string; name: string; size: string; image?: string; url: string; price: number; mrp: number | null; viewers: number; offers: Offer[] };
export type Snapshot = { readOn: string; products: Product[] };

/** EPIK's price next to the shop compared with. diff is in rupees and gap a share of the other price; plus means EPIK costs more. */
export type Row = Product & { rival: Offer; diff: number; gap: number; side: Side };
export type Side = "lower" | "same" | "higher";

/** Within 1% counts as the same price. */
export const SAME = 0.01;
export const sideOf = (gap: number): Side => (Math.abs(gap) <= SAME ? "same" : gap < 0 ? "lower" : "higher");

export function compare(p: Product, against: Against): Row | null {
  const offers = against === "Lowest" ? p.offers : p.offers.filter((o) => o.store === against);
  if (!offers.length) return null;
  const rival = offers.reduce((a, b) => (b.price < a.price ? b : a)), diff = p.price - rival.price, gap = diff / rival.price;
  return { ...p, rival, diff, gap, side: sideOf(gap) };
}

export type Filters = { against: Against; category: string; brand: string; words: string };

/** Cheapest against the other shop first. */
export function rowsFor(products: Product[], f: Filters): Row[] {
  const words = f.words.toLowerCase().split(/\s+/).filter(Boolean);
  return products
    .filter((p) => (!f.category || p.category === f.category) && (!f.brand || p.brand === f.brand) && words.every((w) => `${p.name} ${p.size}`.toLowerCase().includes(w)))
    .flatMap((p) => compare(p, f.against) ?? [])
    .sort((a, b) => a.gap - b.gap || b.viewers - a.viewers);
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type Count = { total: number; lower: number; same: number; higher: number; gap: number | null };
export const count = (rows: Row[]): Count => ({
  total: rows.length,
  lower: rows.filter((r) => r.side === "lower").length,
  same: rows.filter((r) => r.side === "same").length,
  higher: rows.filter((r) => r.side === "higher").length,
  gap: median(rows.map((r) => r.gap)),
});

export type Group = Count & { name: string };
/** One line per brand or category; small groups are left out because one product would decide the number. */
export function groups(rows: Row[], by: "brand" | "category", least = 3): Group[] {
  const map = new Map<string, Row[]>();
  for (const r of rows) map.set(r[by], [...(map.get(r[by]) ?? []), r]);
  return [...map].filter(([, a]) => a.length >= least).map(([name, a]) => ({ name, ...count(a) })).sort((a, b) => a.gap! - b.gap! || b.total - a.total);
}

export const storeGroups = (products: Product[], f: Filters): Group[] => STORES.map((name) => ({ name, ...count(rowsFor(products, { ...f, against: name })) })).filter((g) => g.total);

/** Where EPIK costs more, the most opened first: the ones worth fixing. */
export const toFix = (rows: Row[]): Row[] => rows.filter((r) => r.side === "higher").sort((a, b) => b.viewers - a.viewers);
export const bestDeals = (rows: Row[]): Row[] => rows.filter((r) => r.side === "lower").sort((a, b) => b.viewers - a.viewers);

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
export const percent = (gap: number) => `${Math.abs(gap * 100).toFixed(Math.abs(gap) < 0.0995 ? 1 : 0)}%`;
export const signed = (gap: number) => (sideOf(gap) === "same" ? "Same" : `${gap < 0 ? "−" : "+"}${percent(gap)}`);
export const storeName = (s: Store) => (s === "Brand store" ? "the brand's own store" : s);

/** One or two plain lines for the product panel. */
export function brief(r: Row): string {
  const others = r.offers.length, shop = storeName(r.rival.store);
  const lead = r.side === "same" ? `EPIK is level with ${shop}.` : r.side === "lower" ? `EPIK is ${rupees(-r.diff)} cheaper than ${shop}.` : `EPIK is ${rupees(r.diff)} more than ${shop}.`;
  if (r.side === "higher") return `${lead} ${r.mrp && r.price >= r.mrp ? "It is still listed at full MRP." : `Matching it means a ${percent(r.diff / r.price)} cut.`}`;
  if (r.mrp && r.rival.price > r.mrp) return `${lead} That is above the MRP shown on EPIK, so check if EPIK's MRP is out of date.`;
  return others > 1 && r.offers.every((o) => r.price < o.price * (1 - SAME)) ? `${lead} It is the lowest of all ${others + 1} shops.` : lead;
}

/** Plain sentences about a group of products. */
export function findings(rows: Row[]): string[] {
  const out: string[] = [], up = rows.filter((r) => r.side === "higher"), down = rows.filter((r) => r.side === "lower");
  const name = (r: Row) => [r.name, r.size].filter(Boolean).join(", ");
  if (up.length) {
    const worst = up.reduce((a, b) => (b.gap > a.gap ? b : a)), seen = up.reduce((a, b) => (b.viewers > a.viewers ? b : a));
    out.push(`Biggest gap: ${name(worst)}, ${rupees(worst.diff)} more than ${storeName(worst.rival.store)}.`);
    if (seen.viewers) out.push(`Fix first: ${name(seen)}. ${seen.viewers.toLocaleString("en-IN")} people opened it in 30 days and it costs ${rupees(seen.diff)} more.`);
    const full = up.filter((r) => r.mrp && r.price >= r.mrp).length;
    if (full) out.push(`${full} of the ${up.length} that cost more ${full === 1 ? "is" : "are"} still at full MRP.`);
  }
  if (down.length) {
    const best = down.reduce((a, b) => (b.viewers > a.viewers ? b : a));
    if (best.viewers) out.push(`Good for ads: ${name(best)}. ${rupees(-best.diff)} cheaper, and ${best.viewers.toLocaleString("en-IN")} people opened it.`);
  }
  return out;
}
