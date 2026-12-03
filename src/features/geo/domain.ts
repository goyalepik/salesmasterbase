// Sales Map: the monthly geo snapshot (built by scripts/geo/build.py from the geo analysis workbook) and the
// small rules the page uses. Values are ₹ lakhs incl. GST, as in the workbook. No customer details ever.

export type Measures = { orders: number; customers: number; units: number; gmv: number; nmv: number };
export type Named = Measures & { name: string };
export type StateRow = Named & { cities: number; tierNmv: [number, number, number] };
export type CityRow = Named & { state: string; tier: string; lat: number; lon: number };
export type ZoneRow = { name: string; blr: Measures; out: Measures; none: Measures; total: Measures };
export type Matrix = { columns: string[]; rows: { city: string; values: number[] }[] };

export type GeoSnapshot = {
  month: string;
  source: string;
  builtAt: string;
  totals: Measures & { discount: number };
  zones: Named[];
  tiers: Named[];
  noAddress: Measures | null;
  states: StateRow[];
  cities: CityRow[];
  categories: ZoneRow[];
  brands: ZoneRow[];
  sources: ZoneRow[];
  segments: ZoneRow[];
  cityCategoryNmv: Matrix;
  cityCategoryOrders: Matrix;
  cityBrandNmv: Matrix;
};

export type Metric = "nmv" | "orders" | "customers" | "aov";
export const METRICS: { id: Metric; label: string; long: string }[] = [
  { id: "nmv", label: "NMV", long: "Net merchandise value, incl. GST" },
  { id: "orders", label: "Orders", long: "Orders" },
  { id: "customers", label: "Customers", long: "Customers" },
  { id: "aov", label: "AOV", long: "Average order value" },
];

/** Average order value in rupees (NMV is in lakhs). */
export function aov(m: Measures): number {
  return m.orders ? (m.nmv * 1e5) / m.orders : 0;
}

export function valueOf(m: Measures, metric: Metric): number {
  return metric === "aov" ? aov(m) : m[metric];
}

/** ₹ from lakhs: ₹2.88 Cr, ₹21.8 L, ₹65K. */
export function lakhs(v: number): string {
  if (!Number.isFinite(v) || v === 0) return "₹0";
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (a >= 100) return `${sign}₹${(a / 100).toFixed(2)} Cr`;
  if (a >= 1) return `${sign}₹${a >= 10 ? a.toFixed(1) : a.toFixed(2)} L`;
  return `${sign}₹${Math.round(a * 100)}K`;
}

/** ₹ from rupees, short: ₹47.6K, ₹1.2 L. */
export function rupees(v: number): string {
  if (!Number.isFinite(v) || v === 0) return "₹0";
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(1)}K`;
  return `₹${Math.round(v)}`;
}

export function count(v: number): string {
  return Math.round(v).toLocaleString("en-IN");
}

export function fmt(v: number, metric: Metric): string {
  if (metric === "nmv") return lakhs(v);
  if (metric === "aov") return rupees(v);
  return count(v);
}

export function pct(part: number, whole: number, digits = 0): string {
  if (!whole) return "0%";
  const p = (part / whole) * 100;
  return `${p > 0 && p < 1 && digits === 0 ? "<1" : p.toFixed(digits)}%`;
}

const NICE = [1, 2, 2.5, 5];
function snap(v: number): number {
  if (v <= 0) return 0;
  const e = Math.floor(Math.log10(v));
  const base = 10 ** e;
  let best = base;
  for (const m of [...NICE, 10]) if (Math.abs(Math.log(m * base) - Math.log(v)) < Math.abs(Math.log(best) - Math.log(v))) best = m * base;
  return Number(best.toPrecision(3));
}

/**
 * Up to n round thresholds that split the values into classes of similar size (quantiles snapped to 1, 2, 2.5, 5 × 10^k).
 * A value v falls in class i where i = number of thresholds ≤ v.
 */
export function niceBreaks(values: number[], n = 6): number[] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 2) return v.length ? [snap(v[0])] : [];
  const out: number[] = [];
  for (let i = 1; i <= n; i++) {
    const q = v[Math.min(v.length - 1, Math.floor((i / (n + 1)) * v.length))];
    const s = snap(q);
    if (s > v[0] && s <= v[v.length - 1] && !out.includes(s)) out.push(s);
  }
  return out.sort((a, b) => a - b);
}

export function classOf(v: number, breaks: number[]): number {
  if (!(v > 0)) return -1;
  let i = 0;
  while (i < breaks.length && v >= breaks[i]) i++;
  return i;
}

/** Match a state name from the sheet to the map's name (spelling, "&", old names). */
export function stateKey(name: string): string {
  const k = name.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
  const ALIAS: Record<string, string> = {
    orissa: "odisha",
    pondicherry: "puducherry",
    nctofdelhi: "delhi",
    newdelhi: "delhi",
    uttaranchal: "uttarakhand",
    jammukashmir: "jammuandkashmir",
    andamannicobarislands: "andamanandnicobarislands",
  };
  return ALIAS[k] ?? k;
}

/** Fit a box into the map frame: scale and shift for a smooth zoom. */
export function fitBox(box: [number, number, number, number], w: number, h: number, fill = 0.72, maxK = 9): { k: number; tx: number; ty: number } {
  const bw = Math.max(1, box[2] - box[0]);
  const bh = Math.max(1, box[3] - box[1]);
  const k = Math.max(1, Math.min(maxK, Math.min(w / bw, h / bh) * fill));
  const cx = (box[0] + box[2]) / 2;
  const cy = (box[1] + box[3]) / 2;
  return { k, tx: w / 2 - k * cx, ty: h / 2 - k * cy };
}

export function tierIndex(tier: string): 0 | 1 | 2 {
  return /1/.test(tier) ? 0 : /2/.test(tier) ? 1 : 2;
}

/** The few lines worth saying out loud, worked out from the snapshot. */
export function standouts(s: GeoSnapshot): { title: string; body: string }[] {
  const out: { title: string; body: string }[] = [];
  const total = s.totals.nmv;
  const blr = s.zones.find((z) => /bengaluru|blr/i.test(z.name));
  const rest = s.zones.find((z) => /outstation/i.test(z.name));
  const cities = [...s.cities].sort((a, b) => b.nmv - a.nmv);
  const home = cities[0];

  if (rest && blr) {
    const restCities = s.cities.filter((c) => c !== home).length;
    const restStates = new Set(s.cities.filter((c) => c !== home).map((c) => c.state)).size;
    out.push({
      title: `${pct(rest.nmv, total)} of sales are outside ${home?.name ?? "Bengaluru"}`,
      body: `${lakhs(rest.nmv)} from ${restCities} cities in ${restStates} states. ${home?.name ?? "Bengaluru"} alone is ${pct(blr.nmv, total)}.`,
    });
  }

  const second = cities[1];
  if (second) {
    const row = s.cityCategoryNmv.rows.find((r) => r.city === second.name);
    let mix = "";
    if (row) {
      const sum = row.values.reduce((a, b) => a + b, 0);
      const top = row.values.indexOf(Math.max(...row.values));
      if (sum > 0) mix = `, ${pct(row.values[top], sum)} of it ${s.cityCategoryNmv.columns[top].toLowerCase()}`;
    }
    out.push({ title: `${second.name} is the #2 city`, body: `${lakhs(second.nmv)} from ${second.orders} orders${mix}.` });
  }

  const t2 = s.tiers.find((t) => /2/.test(t.name));
  const t3 = s.tiers.find((t) => /3/.test(t.name));
  if (t2 && t3 && t3.nmv > t2.nmv) {
    out.push({ title: "Small towns beat Tier 2 cities", body: `Tier 3 towns brought ${lakhs(t3.nmv)}, Tier 2 cities ${lakhs(t2.nmv)}.` });
  }

  const skew = s.categories
    .filter((c) => c.total.nmv >= total * 0.03)
    .map((c) => ({ name: c.name, out: c.out.nmv / (c.blr.nmv + c.out.nmv || 1), nmv: c.total.nmv }))
    .sort((a, b) => b.out - a.out)[0];
  if (skew && skew.out > 0.6) {
    out.push({ title: `${skew.name} sell mostly outside ${home?.name ?? "Bengaluru"}`, body: `${Math.round(skew.out * 100)}% of ${skew.name.toLowerCase()} NMV (${lakhs(skew.nmv)}) ships out of town.` });
  }

  if (blr && rest && blr.orders && rest.orders) {
    out.push({ title: "Bigger baskets at home", body: `Average order ${rupees(aov(blr))} in ${home?.name ?? "Bengaluru"} and ${rupees(aov(rest))} outstation.` });
  }
  return out;
}
