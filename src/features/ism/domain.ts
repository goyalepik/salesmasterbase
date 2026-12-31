// Intelligent Sales Monitoring: the numbers. Pure functions over one month's snapshot, so every view can be filtered.

export type Line = {
  id: string; cx: string; day: string; cat: string; brand: string; product: string; hub: string; poc: string;
  channel: string; source: string; new: boolean; followUp: boolean;
  gmv: number; nmv: number; nmvEx: number; disc: number; cogs: number | null; nm: number | null;
  paid: number; due: number; status: string; tat: number | null; city: string; qty: number; order: number;
};

export type CdeTarget = { name: string; hub: string; target: number; revenue: number; count: number };

export type Snapshot = {
  month: string; source: string; builtAt: string; rule: string;
  /** Lines finance has not filled yet; their value is the team's own link price. */
  notFilled?: number;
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

/** Below this share of sales with a known cost, a margin would describe a few orders, not the month, so none is given. */
const MIN_COSTED = 0.5;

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
    gmv, nmv, nmvEx, disc, gst: nmv - nmvEx, cogs, nm, nmPct: costedNmvEx && costedNmvEx >= nmvEx * MIN_COSTED ? nm / costedNmvEx : null,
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
export function daily(ls: Line[], month: string): Array<{ day: string; nmv: number; orders: number; nm: number }> {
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
export function trends(ls: Line[], month: string, /** The last day with numbers; later days are left out. */ until = "9999") {
  const days = daily(ls, month).filter((d) => d.day <= until);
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

/** The day key of a snapshot's month, "2026-12", and its last day with a sale. */
export const monthKey = (s: Snapshot) => s.lines[0]?.day.slice(0, 7) ?? "";
export const lastDay = (s: Snapshot) => s.lines.reduce((d, l) => (l.day > d ? l.day : d), "");
/** The same days of the month before, so a month in progress is compared fairly. */
export const sameDays = (before: Snapshot, until: string) => (until.slice(8) >= "30" ? before.lines : before.lines.filter((l) => l.day.slice(8) <= until.slice(8)));
export const hasPnl = (fin: Record<string, number>) => fin["Salary Cost"] != null;

export type PnlStep = { label: string; value: number; kind: "total" | "less"; note?: string };

/** GMV down to EBITDA: the sales lines from the order rows, the costs from finance's closed P&L of the month. Stops where the numbers stop: no cost of goods yet, or no closed P&L yet. */
export function pnl(t: Totals, fin: Record<string, number>, whole: boolean): PnlStep[] {
  const steps: PnlStep[] = [
    { label: "GMV at list price", value: t.gmv, kind: "total" },
    { label: "Discounts", value: -t.disc, kind: "less" },
    { label: "GST", value: -t.gst, kind: "less" },
    { label: "Net revenue (NMV ex GST)", value: t.nmvEx, kind: "total" },
  ];
  if (t.nmPct == null) return steps;
  steps.push(
    { label: "Cost of goods", value: -t.cogs, kind: "less", note: t.uncosted ? `${t.uncosted} lines not costed yet` : undefined },
  );
  if (t.uncosted) steps.push({ label: "Not costed yet", value: -t.uncostedNmvEx, kind: "less" });
  steps.push({ label: "Net margin", value: t.nm, kind: "total" });
  if (!whole || !hasPnl(fin)) return steps;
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
