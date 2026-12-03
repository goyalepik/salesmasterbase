// Intelligent Sales Monitoring: the numbers. Pure functions over the November snapshot, so every view can be filtered.

export type Line = {
  id: string; cx: string; day: string; cat: string; brand: string; product: string; hub: string; poc: string;
  channel: string; source: string; new: boolean; followUp: boolean;
  gmv: number; nmv: number; nmvEx: number; disc: number; cogs: number | null; nm: number | null;
  paid: number; due: number; status: string; tat: number | null; city: string; qty: number; order: number;
};

export type CdeTarget = { name: string; hub: string; target: number; revenue: number; count: number };

export type Snapshot = {
  month: string; source: string; builtAt: string; rule: string;
  dropped: Record<string, number>;
  finance: Record<string, number>;
  cdeTargets: CdeTarget[];
  lines: Line[];
};

export type Filter = { cat?: string; hub?: string; channel?: string; poc?: string; brand?: string };
export type FilterKey = keyof Filter;

export function applyFilter(lines: Line[], f: Filter): Line[] {
  return lines.filter((l) => (!f.cat || l.cat === f.cat) && (!f.hub || l.hub === f.hub) && (!f.channel || l.channel === f.channel) && (!f.poc || l.poc === f.poc) && (!f.brand || l.brand === f.brand));
}

export type Totals = {
  gmv: number; nmv: number; nmvEx: number; disc: number; gst: number; cogs: number; nm: number; nmPct: number | null;
  costedNmvEx: number; uncostedNmvEx: number; uncosted: number;
  orders: number; lines: number; units: number; customers: number; newCustomers: number; repeatCustomers: number;
  aov: number; discPct: number; paid: number; due: number; collectedPct: number | null;
};

export function totals(ls: Line[]): Totals {
  let gmv = 0, nmv = 0, nmvEx = 0, disc = 0, cogs = 0, nm = 0, costedNmvEx = 0, uncostedNmvEx = 0, uncosted = 0, orders = 0, units = 0, paid = 0, due = 0;
  const cx = new Map<string, boolean>();
  for (const l of ls) {
    gmv += l.gmv; nmv += l.nmv; nmvEx += l.nmvEx; disc += l.disc; orders += l.order; units += l.qty; paid += l.paid; due += l.due;
    if (l.cogs != null && l.nm != null) { cogs += l.cogs; nm += l.nm; costedNmvEx += l.nmvEx; } else { uncosted += 1; uncostedNmvEx += l.nmvEx; }
    cx.set(l.cx, (cx.get(l.cx) ?? true) && l.new);
  }
  const newCustomers = [...cx.values()].filter(Boolean).length;
  return {
    gmv, nmv, nmvEx, disc, gst: nmv - nmvEx, cogs, nm, nmPct: costedNmvEx ? nm / costedNmvEx : null,
    costedNmvEx, uncostedNmvEx, uncosted, orders: Math.round(orders), lines: ls.length, units, customers: cx.size,
    newCustomers, repeatCustomers: cx.size - newCustomers, aov: orders ? nmv / orders : 0, discPct: gmv ? disc / gmv : 0,
    paid, due, collectedPct: paid + due ? paid / (paid + due) : null,
  };
}

export type Group = Totals & { key: string; share: number };

/** Totals per group, biggest NMV first, with each group's share of the NMV. */
export function groupBy(ls: Line[], key: (l: Line) => string): Group[] {
  const map = new Map<string, Line[]>();
  for (const l of ls) { const k = key(l) || "Not set"; (map.get(k) ?? map.set(k, []).get(k)!).push(l); }
  const all = ls.reduce((s, l) => s + l.nmv, 0) || 1;
  return [...map.entries()].map(([k, v]) => { const t = totals(v); return { ...t, key: k, share: t.nmv / all }; }).sort((a, b) => b.nmv - a.nmv);
}

/** NMV and orders for every day of the month (days with no sale stay at zero). */
export function daily(ls: Line[], month = "2026-11"): Array<{ day: string; nmv: number; orders: number; nm: number }> {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out = Array.from({ length: days }, (_, i) => ({ day: `${month}-${String(i + 1).padStart(2, "0")}`, nmv: 0, orders: 0, nm: 0 }));
  for (const l of ls) { const d = out[Number(l.day.slice(8, 10)) - 1]; if (d && l.day.startsWith(month)) { d.nmv += l.nmv; d.orders += l.order; d.nm += l.nm ?? 0; } }
  return out;
}

/**
 * Day-by-day series for the headline tiles, smoothed so one bulk day doesn't drown the month:
 * sums and ratios over the last 7 days (fewer at the start of the month), customers as a running count.
 */
export function trends(ls: Line[], month = "2026-11") {
  const days = daily(ls, month);
  const byDay = new Map<string, Line[]>();
  for (const l of ls) (byDay.get(l.day) ?? byDay.set(l.day, []).get(l.day)!).push(l);
  const per = days.map((d) => {
    const dl = byDay.get(d.day) ?? [];
    let gmv = 0, nm = 0, nmvEx = 0;
    for (const l of dl) { gmv += l.gmv; if (l.nm != null) { nm += l.nm; nmvEx += l.nmvEx; } }
    return { nmv: d.nmv, orders: d.orders, gmv, nm, nmvEx, cx: dl.map((l) => l.cx) };
  });
  const roll = (i: number, f: (x: (typeof per)[number]) => number) => per.slice(Math.max(0, i - 6), i + 1).reduce((s, x) => s + f(x), 0);
  const span = (i: number) => Math.min(7, i + 1);
  const seen = new Set<string>();
  return {
    nmv: per.map((_, i) => roll(i, (x) => x.nmv) / span(i)),
    gmv: per.map((_, i) => roll(i, (x) => x.gmv) / span(i)),
    orders: per.map((_, i) => roll(i, (x) => x.orders) / span(i)),
    aov: per.map((_, i) => { const o = roll(i, (x) => x.orders); return o ? roll(i, (x) => x.nmv) / o : 0; }),
    margin: per.map((_, i) => { const e = roll(i, (x) => x.nmvEx); return e ? roll(i, (x) => x.nm) / e : 0; }),
    customers: per.map((x) => { x.cx.forEach((c) => seen.add(c)); return seen.size; }),
  };
}

export type PnlStep = { label: string; value: number; kind: "total" | "less"; note?: string };

/** GMV down to EBITDA: the sales lines from the order rows, the costs from finance's closed November P&L. */
export function pnl(t: Totals, fin: Record<string, number>, whole: boolean): PnlStep[] {
  const steps: PnlStep[] = [
    { label: "GMV at list price", value: t.gmv, kind: "total" },
    { label: "Discounts", value: -t.disc, kind: "less" },
    { label: "GST", value: -t.gst, kind: "less" },
    { label: "Net revenue (NMV ex GST)", value: t.nmvEx, kind: "total" },
    { label: "Cost of goods", value: -t.cogs, kind: "less", note: t.uncosted ? `${t.uncosted} lines not costed yet` : undefined },
  ];
  if (t.uncosted) steps.push({ label: "Not costed yet", value: -t.uncostedNmvEx, kind: "less" });
  steps.push({ label: "Net margin", value: t.nm, kind: "total" });
  if (!whole) return steps;
  const v = (k: string) => fin[k] ?? 0;
  const cm1Costs = v("Demo Partner Cost-Existing") + v("Hub Cost") + v("Outward Logistics");
  const cm1 = t.nm - cm1Costs;
  const fixed = v("Salary Cost") + v("Demo Parter Cost New") + v("Rent and Utilities") + v("Professional Fees") + v("Marketing Consultants");
  steps.push(
    { label: "CDE partner cost", value: -v("Demo Partner Cost-Existing"), kind: "less" },
    { label: "Hubs and delivery", value: -(v("Hub Cost") + v("Outward Logistics")), kind: "less" },
    { label: "Contribution (CM1)", value: cm1, kind: "total" },
    { label: "Salaries", value: -v("Salary Cost"), kind: "less" },
    { label: "New CDE partners", value: -v("Demo Parter Cost New"), kind: "less" },
    { label: "Rent, fees, consultants", value: -(v("Rent and Utilities") + v("Professional Fees") + v("Marketing Consultants")), kind: "less" },
    { label: "EBITDA", value: cm1 - fixed, kind: "total" },
  );
  return steps;
}

/** Where each step's bar starts and ends: totals start at zero, the steps between move the running total. */
export function waterfall(steps: PnlStep[]): Array<PnlStep & { from: number; to: number }> {
  const out: Array<PnlStep & { from: number; to: number }> = [];
  let run = 0;
  for (const s of steps) {
    if (s.kind === "total") { run = s.value; out.push({ ...s, from: 0, to: s.value }); }
    else { out.push({ ...s, from: run, to: run + s.value }); run += s.value; }
  }
  return out;
}

const pctS =(v: number) => `${Math.round(v * 100)}%`;
const lakh = (v: number) => (Math.abs(v) >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : Math.abs(v) >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${(v / 1e3).toFixed(1)}K`);

/** Plain sentences on what stands out, worked out from the numbers (no AI needed). */
export function insights(ls: Line[], targets: CdeTarget[]): string[] {
  const t = totals(ls);
  if (!ls.length) return [];
  const out: string[] = [];
  const cats = groupBy(ls, (l) => l.cat);
  if (cats.length > 1) {
    const top2 = cats[0].share + cats[1].share;
    out.push(`${cats[0].key} and ${cats[1].key} bring ${pctS(top2)} of net sales. ${cats[0].key} earns ${cats[0].nmPct == null ? "no measured" : pctS(cats[0].nmPct)} margin against ${cats[1].nmPct == null ? "no measured" : pctS(cats[1].nmPct)} for ${cats[1].key}.`);
  }
  const ch = groupBy(ls, (l) => l.channel);
  const demo = ch.filter((c) => c.key === "Home demo" || c.key === "Virtual demo");
  const web = ch.find((c) => c.key === "Website");
  if (demo.length && web) {
    const d = demo.reduce((s, c) => ({ nmv: s.nmv + c.nmv, orders: s.orders + c.orders }), { nmv: 0, orders: 0 });
    out.push(`Demo-led sales are ${pctS(d.nmv / t.nmv)} of net sales, at ${lakh(d.nmv / Math.max(1, d.orders))} per order against ${lakh(web.aov)} on the website.`);
  }
  const days = daily(ls).filter((d) => d.nmv > 0);
  const peak = days.reduce((a, b) => (b.nmv > a.nmv ? b : a), days[0]);
  if (peak && peak.nmv > (t.nmv / Math.max(1, days.length)) * 2.5) {
    const dl = ls.filter((l) => l.day === peak.day);
    const lead = groupBy(dl, (l) => l.poc)[0];
    out.push(`${Number(peak.day.slice(8))} Nov alone brought ${pctS(peak.nmv / t.nmv)} of the month: ${lakh(peak.nmv)} from ${dl.length} lines${lead && lead.share > 0.3 ? `, led by ${lead.key}` : ""}.`);
  }
  const best = cats.filter((c) => c.nmv > t.nmv * 0.03 && c.nmPct != null).sort((a, b) => (b.nmPct ?? 0) - (a.nmPct ?? 0))[0];
  if (best) out.push(`${best.key} is the richest large category at ${pctS(best.nmPct ?? 0)} net margin on ${lakh(best.nmv)} of sales.`);
  if (targets.length) {
    const byPoc = new Map(groupBy(ls, (l) => l.poc).map((g) => [g.key, g.nmv]));
    const withTarget = targets.filter((c) => c.target > 0);
    const hit = withTarget.filter((c) => (byPoc.get(c.name) ?? 0) >= c.target).length;
    out.push(`${hit} of ${withTarget.length} CDEs with a target beat it. Team revenue against target: ${pctS([...withTarget].reduce((s, c) => s + (byPoc.get(c.name) ?? 0), 0) / Math.max(1, withTarget.reduce((s, c) => s + c.target, 0)))}.`);
  }
  if (t.customers) out.push(`${pctS(t.repeatCustomers / t.customers)} of customers had bought from EPIK before.`);
  if (t.collectedPct != null) out.push(`${pctS(t.collectedPct)} of the money is collected; ${lakh(t.due)} is still to come.`);
  return out;
}
