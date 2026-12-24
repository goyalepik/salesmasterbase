// What a tap on the PostHog page asks for, and what comes back. No network here, so it is easy to test.
import { ADVICE, int, pct, rate, readProducts, sourceName, type Analysis, type ProductRow } from "./domain";
import * as q from "./queries";

export type Look = { kind: "call" | "pay" | "free" | "search" | "nothing" | "product" | "source" | "device" | "day"; key: string } | { kind: "did" | "left"; key: q.FunnelId; step: number };
export type Count = { name: string; people: number; times: number };
export type Drill = { people: number; times: number; days: Count[]; hours: Count[]; products: Count[]; stores: Count[]; cities: Count[]; devices: Count[]; sources: Count[]; opened: ProductRow[]; advice: string | null; link: string };

/** The question behind a tap, or null when it is not something this page shows. Names are looked up in the numbers already read, never trusted as sent. */
export function whereFor(look: Look, a: Analysis, d: q.Days): { where: q.Where; days: q.Days } | null {
  const only = (where: q.Where | null, days = d) => (where ? { where, days } : null);
  if (look.kind === "did" || look.kind === "left") {
    const steps = Object.hasOwn(q.FUNNELS, look.key) ? q.FUNNELS[look.key] : null, now = steps?.[look.step], next = steps?.[look.step + 1];
    return !now ? null : look.kind === "did" ? only(q.didStep(now)) : next ? only(q.stoppedAfter(now, next, d)) : null;
  }
  const key = look.key;
  switch (look.kind) {
    case "call": { const r = a.outcomes.callWhy.find((x) => x.label === key); return only(r ? q.becauseOf(q.CALL_FAILED, r.raw) : null); }
    case "pay": { const r = a.outcomes.payWhy.find((x) => x.label === key); return only(r ? q.becauseOf(q.PAY_FAILED, r.raw) : null); }
    case "free": return only(q.didStep(q.NOBODY_FREE));
    case "search": case "nothing": return only(a.searches.some((s) => s.words === key) ? q.searched(look.kind === "search" ? "search_submitted" : "search_no_results", key) : null);
    case "product": return only(a.products.some((p) => p.name === key) ? q.openedProduct(key) : null);
    case "source": { const s = a.sources.find((x) => x.name === key); return only(s?.raw ? q.landedFrom("traffic_source", s.raw) : null); }
    case "device": { const s = a.devices.find((x) => x.name === key); return only(s?.raw ? q.landedFrom("device_type", s.raw) : null); }
    case "day": return a.daily.some((x) => x.day.slice(0, 10) === key) ? only(q.didStep([q.VISIT]), { from: key, to: key }) : null;
    default: return null;
  }
}

export function readDrill(parts: unknown, opened: unknown, look: Look, link: string): Drill {
  const rows = (Array.isArray(parts) ? (parts as unknown[][]) : []).map((r) => ({ part: String(r[0]), name: String(r[1] ?? "").trim(), people: Number(r[2]) || 0, times: Number(r[3]) || 0 }));
  const of = (part: string, label = (s: string) => s): Count[] => rows.filter((r) => r.part === part && r.name).map(({ name, people, times }) => ({ name: label(name), people, times }));
  const whole = of("all")[0], hours = new Map(of("hour").map((h) => [Number(h.name), h]));
  return {
    people: whole?.people ?? 0, times: whole?.times ?? 0, days: of("day").sort((a, b) => a.name.localeCompare(b.name)),
    hours: whole ? Array.from({ length: 24 }, (_, h) => ({ name: String(h), people: hours.get(h)?.people ?? 0, times: hours.get(h)?.times ?? 0 })) : [],
    products: of("product"), stores: of("store"), cities: of("city"), devices: of("device", sourceName), sources: of("source", sourceName),
    opened: readProducts(opened).filter((p) => !(look.kind === "product" && p.name === look.key)), advice: look.kind === "call" || look.kind === "pay" ? ADVICE[look.key] ?? null : null, link,
  };
}

export const hourLabel = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`;
export function drillLines(d: Drill): string[] {
  const out: string[] = [];
  if (d.people < 5) return out;
  const share = (n: number) => pct(rate(n, d.people));
  let best = { from: 0, n: 0 };
  for (let h = 0; h + 2 < d.hours.length; h++) { const n = d.hours[h].times + d.hours[h + 1].times + d.hours[h + 2].times; if (n > best.n) best = { from: h, n }; }
  if (best.n / d.times >= 0.2) out.push(`Busiest from ${hourLabel(best.from)} to ${hourLabel(best.from + 3)}: ${pct(best.n / d.times)} of it.`);
  if (d.products.length > 1) out.push(`${d.products[0].name.split("|")[0].trim()} comes up most: ${int(d.products[0].people)} people (${share(d.products[0].people)}).`);
  if (d.stores.length > 1) out.push(`${d.stores[0].name} is the top store, with ${int(d.stores[0].people)} people (${share(d.stores[0].people)}).`);
  if (d.devices.length > 1) out.push(`${share(d.devices[0].people)} were on ${d.devices[0].name.toLowerCase()}.`);
  if (d.cities.length > 1) out.push(`${d.cities[0].name} leads by city, with ${share(d.cities[0].people)} of them.`);
  if (d.times / d.people >= 1.5) out.push(`They did it ${(d.times / d.people).toFixed(1)} times each on average.`);
  return out;
}
