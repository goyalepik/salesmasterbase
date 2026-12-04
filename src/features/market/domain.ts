import type { RawShelf } from "./shelf";

// Market Intel: the cited category research for EPIK Life, plus a small question engine that answers from it.
// Pure functions only; the report itself never goes into git (built by scripts/market/build.py).

export type Source = { id: number; title: string; publisher: string; url: string; date: string };
export type Fact = { metric: string; value: string; number: number | null; unit: string; year: string; estimate: boolean; src: number };
export type ScoreKey = "size" | "growth" | "headroom" | "store_fit" | "demo_edge" | "install_service" | "ticket" | "margin";
export type Score = {
  size_cr_low: number | null; size_cr_high: number | null; size_year: string | null;
  cagr_pct: number | null; cagr_range: string | null; penetration_pct: number | null; online_share_pct: number | null;
  ticket_low: number | null; ticket_high: number | null; store_margin_pct: number | null; concentration: string | null;
  scores: Record<ScoreKey, number>; reasons: Record<ScoreKey, string>; confidence: Record<ScoreKey, string>;
  profit_score: number; profit_score_100: number; tier: string; verdict: string;
};
export type AmazonItem = { rank: number; title: string; brand: string; price: number | null; rating: number | null; ratings: number | null };
export type Category = { name: string; group: string; summary: string; brands: string[]; facts: Fact[]; score?: Score; amazon?: { list: string; url: string; note: string; items: AmazonItem[] } };
export type Theme = { name: string; group: null; summary: string; brands: string[]; facts: Fact[] };
export type Report = {
  edition: string; builtAt: string; method: string; bigCalls: string[]; amazonReadAt: string | null;
  categories: Category[]; retail: Theme[]; online: Theme[]; companies: Theme[]; sources: Source[];
  /** Raw Amazon and Flipkart listings; the server turns them into a ShelfView and leaves them out of the page. */
  marketplaces?: RawShelf[];
};

export const SCORE_KEYS: Array<{ key: ScoreKey; label: string; weight: number }> = [
  { key: "demo_edge", label: "Demo changes the sale", weight: 2 },
  { key: "margin", label: "Room for margin", weight: 2 },
  { key: "ticket", label: "Ticket size", weight: 1.5 },
  { key: "store_fit", label: "Still sold in stores", weight: 1.5 },
  { key: "growth", label: "Growth", weight: 1 },
  { key: "headroom", label: "Homes yet to buy", weight: 1 },
  { key: "size", label: "Market size", weight: 1 },
  { key: "install_service", label: "Install and service", weight: 1 },
];

export const METRIC_LABEL: Record<string, string> = {
  market_size: "Market size", growth: "Growth", brand_share: "Brands", price_band: "Prices", retail_margin: "Store margin",
  online_share: "Online vs store", demo_need: "Demo", trend: "Trends", seasonality: "Season", returns: "Returns", store_economics: "Store economics", other: "Other",
};

export const TIERS = ["Lead with", "Add next", "Sell as add-on", "Avoid for now"] as const;

/** Categories best first: by profit score, then by name. Unscored ones go last. */
export function ranked(cs: Category[]): Category[] {
  return [...cs].sort((a, b) => (b.score?.profit_score ?? -1) - (a.score?.profit_score ?? -1) || a.name.localeCompare(b.name));
}

export function sizeMid(s?: Score): number | null {
  if (!s) return null;
  const lo = s.size_cr_low, hi = s.size_cr_high;
  if (lo != null && hi != null) return Math.sqrt(lo * hi);
  return lo ?? hi;
}

/** ₹ crore in short words: 2,800 → "₹2,800 Cr", 120000 → "₹1.2 lakh Cr". */
export function crore(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "not found";
  if (v >= 100000) return `₹${(v / 100000).toFixed(v >= 1000000 ? 0 : 1)} lakh Cr`;
  return `₹${Math.round(v).toLocaleString("en-IN")} Cr`;
}

export function sizeRange(s?: Score): string {
  if (!s || (s.size_cr_low == null && s.size_cr_high == null)) return "not found";
  if (s.size_cr_low != null && s.size_cr_high != null && Math.abs(s.size_cr_high - s.size_cr_low) / s.size_cr_high > 0.08) return `${crore(s.size_cr_low)} to ${crore(s.size_cr_high)}`;
  return crore(s.size_cr_high ?? s.size_cr_low);
}

/** The same range, short enough for a table cell: "₹542-738 Cr", "₹3.6-4.2 lakh Cr". */
export function sizeShort(s?: Score): string {
  if (!s || (s.size_cr_low == null && s.size_cr_high == null)) return "not found";
  const lo = s.size_cr_low, hi = s.size_cr_high;
  if (lo == null || hi == null || Math.abs(hi - lo) / hi <= 0.08) return crore(hi ?? lo);
  const a = crore(lo), b = crore(hi);
  const unit = (x: string) => x.replace(/^₹[\d,.]+ /, "");
  return unit(a) === unit(b) ? `${a.replace(/ .*$/, "")}-${b.replace(/^₹/, "")}` : `${a} to ${b}`;
}

export function ticketShort(s?: Score): string {
  if (!s || (s.ticket_low == null && s.ticket_high == null)) return "not found";
  if (s.ticket_low != null && s.ticket_high != null && s.ticket_low !== s.ticket_high) return `${rupees(s.ticket_low)}-${rupees(s.ticket_high).replace(/^₹/, "")}`;
  return rupees(s.ticket_high ?? s.ticket_low);
}

export function rupees(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "-";
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)} L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}K`;
  return `₹${Math.round(v)}`;
}

export function ticket(s?: Score): string {
  if (!s || (s.ticket_low == null && s.ticket_high == null)) return "not found";
  if (s.ticket_low != null && s.ticket_high != null && s.ticket_low !== s.ticket_high) return `${rupees(s.ticket_low)} to ${rupees(s.ticket_high)}`;
  return rupees(s.ticket_high ?? s.ticket_low);
}

export const pctOr = (v: number | null | undefined, none = "not found") => (v == null || !Number.isFinite(v) ? none : `${Math.round(v * 10) / 10}%`);

/* ---------------- Ask: answers from the cited facts, no AI service needed ---------------- */

export type Answer = { lines: string[]; cites: number[]; open?: string[]; facts?: Array<{ where: string; fact: Fact }> };

const ALIASES: Array<[RegExp, string]> = [
  [/robot|robo ?vac|rvc|robovac/, "Robot vacuum cleaners"],
  [/stick vac|cordless vac|dyson/, "Cordless stick vacuums"],
  [/wet[- ]?dry|floor wash/, "Wet-dry floor washers"],
  [/air purif/, "Air purifiers"],
  [/water purif|\bro\b|kent|aquaguard/, "Water purifiers (RO/UV)"],
  [/dehumid/, "Dehumidifiers"],
  [/air ?fr/, "Air fryers"],
  [/mixer|grinder|juicer/, "Mixer grinders and juicers"],
  [/coffee|espresso/, "Coffee machines"],
  [/dish ?wash/, "Dishwashers"],
  [/microwave|\botg\b|oven/, "Microwave ovens and OTGs"],
  [/chimney|\bhobs?\b/, "Kitchen chimneys and built-in hobs"],
  [/thermomix|multi ?cook|smart cook|cooker/, "Smart / multi cookers (Thermomix-type included)"],
  [/fridge|refrigerator/, "Refrigerators"],
  [/washing machine|(?<!dish)\bwashers?\b|front[- ]?load|top[- ]?load|tumble dryer|clothes dryer/, "Washing machines and dryers"],
  [/\bacs?\b|air condition/, "Air conditioners"],
  [/cooler/, "Air coolers"],
  [/\bfans?\b|bldc/, "BLDC ceiling fans"],
  [/geyser|water heater/, "Water heaters / geysers"],
  [/\btvs?\b|television/, "Televisions"],
  [/soundbar|home theat/, "Soundbars and home theatre"],
  [/projector/, "Projectors"],
  [/premium phone|iphone|above (rs|₹) ?30/, "Smartphones - premium (above Rs 30,000)"],
  [/phone|mobile/, "Smartphones (overall)"],
  [/laptop|\bpcs?\b|notebook/, "Laptops (PCs)"],
  [/tablet|ipad/, "Tablets"],
  [/watch|fitness band|wearable/, "Smartwatches and fitness bands"],
  [/earbud|\btws\b|headphone/, "TWS earbuds and headphones"],
  [/speaker/, "Bluetooth and smart speakers"],
  [/camera(?! .*door)|gopro|action cam/, "Cameras and action cameras"],
  [/console|playstation|\bps5\b|xbox|gaming/, "Gaming consoles"],
  [/hair ?dryer|styler|straighten/, "Hair dryers and stylers"],
  [/trimmer|shaver/, "Trimmers and shavers"],
  [/massag/, "Massagers and massage chairs"],
  [/door ?lock|smart lock/, "Smart door locks"],
  [/security cam|doorbell|cctv/, "Home security cameras and video doorbells"],
  [/treadmill|fitness equip|home gym/, "Home fitness equipment (treadmills etc.)"],
];

const METRIC_WORDS: Array<[RegExp, string, ScoreKey | null]> = [
  [/margin|profit|earn/, "retail_margin", "margin"],
  [/size|how big|market|worth|crore/, "market_size", "size"],
  [/grow|cagr|fast/, "growth", "growth"],
  [/online|e-?com|amazon|flipkart|offline|store/, "online_share", "store_fit"],
  [/price|ticket|cost|expensive|cheap|aov/, "price_band", "ticket"],
  [/brand|who leads|leader|share/, "brand_share", null],
  [/return/, "returns", null],
  [/demo/, "demo_need", "demo_edge"],
  [/install|service|amc/, "other", "install_service"],
  [/penetrat|homes|own/, "other", "headroom"],
  [/season|summer|festive|diwali/, "seasonality", null],
];

const STOP = new Set("a an the of in on for to and or is are be what which how do does we our us i me it its this that with by from at as much many should can could would about vs versus best top most more less than india epik life sell selling".split(" "));

export function findCategories(r: Report, q: string): Category[] {
  const s = q.toLowerCase();
  const names = new Set<string>();
  for (const c of r.categories) if (s.includes(c.name.toLowerCase())) names.add(c.name);
  for (const [re, name] of ALIASES) if (re.test(s)) names.add(name);
  if (names.has("Smartphones - premium (above Rs 30,000)") && !/\bphones? overall|all phones/.test(s)) names.delete("Smartphones (overall)");
  return r.categories.filter((c) => names.has(c.name));
}

function words(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9₹% ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
}

/** Answer a founder's question from the report: rankings, one category, a comparison, or the closest facts. */
const GENERIC_FIRST = new Set(["blue", "stove", "electronics", "other", "store", "robot", "robot-vacuum", "big", "consumer", "the"]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Name keys for each company or theme: "Vijay Sales (retailer)" -> ["vijay sales", "vijay"], "Croma / Infiniti Retail" -> ["croma", "infiniti retail"]. */
export function entityKeys(name: string): string[] {
  const keys = new Set<string>();
  const [head, list] = name.split(":");
  for (const part of head.replace(/\(.*?\)/g, "").split("/")) {
    const p = part.trim().toLowerCase();
    if (!p) continue;
    const n = p.split(/\s+/);
    if (n.length <= 3) keys.add(p);
    if (n[0].length >= 2 && !GENERIC_FIRST.has(n[0])) keys.add(n[0]);
  }
  for (const b of (list ?? "").split(/,| and /)) { const k = b.replace(/\(.*?\)/g, "").trim().toLowerCase(); if (k && k.split(/\s+/).length <= 2) keys.add(k); }
  return [...keys];
}

/** Companies and themes named in a question. */
export function findEntities(r: Report, q: string): string[] {
  return [...r.companies, ...r.retail, ...r.online]
    .filter((t) => entityKeys(t.name).some((k) => new RegExp(`(^|[^a-z0-9])${esc(k)}($|[^a-z0-9])`, "i").test(q)))
    .map((t) => t.name);
}

export function ask(r: Report, question: string): Answer {
  const q = question.toLowerCase().trim();
  if (!q) return { lines: ["Ask about a category, a margin, a brand or a channel."], cites: [] };
  const named = findEntities(r, q).filter((n) => r.companies.some((c) => c.name === n)); // a company named wins over a category word
  const cats = named.length ? [] : findCategories(r, q);
  const metric = METRIC_WORDS.find(([re]) => re.test(q));
  const scored = ranked(r.categories).filter((c) => c.score);
  const wantsList = /\b(best|top|which|what categor|most|highest|lead|focus|start|worst|avoid|lowest|least|rank)\b/.test(q);

  // Rankings: "which categories have the best margin", "what should we avoid"
  if (!cats.length && wantsList && scored.length) {
    const worst = /\b(worst|avoid|lowest|least|weak)\b/.test(q);
    const key = metric?.[2] ?? null;
    const list = [...scored].sort((a, b) => {
      const d = key ? b.score!.scores[key] - a.score!.scores[key] : 0;
      return (worst ? -d : d) || (worst ? a.score!.profit_score - b.score!.profit_score : b.score!.profit_score - a.score!.profit_score);
    }).slice(0, 6);
    const what = key ? SCORE_KEYS.find((k) => k.key === key)?.label.toLowerCase() : "profit score";
    return {
      lines: [
        worst ? `Weakest on ${what}:` : `Strongest on ${what}:`,
        ...list.map((c, i) => `${i + 1}. ${c.name}: ${c.score!.profit_score_100}/100${key ? `, ${what} ${c.score!.scores[key]}/5` : ""}. ${key ? c.score!.reasons[key] : c.score!.verdict}`),
      ],
      cites: [], open: list.map((c) => c.name),
    };
  }

  // Compare two or more categories
  if (cats.length >= 2) {
    const cs = cats.slice(0, 4);
    return {
      lines: cs.map((c) => c.score
        ? `${c.name}: ${c.score.profit_score_100}/100 (${c.score.tier}). Market ${sizeRange(c.score)}, growth ${pctOr(c.score.cagr_pct)}, online ${pctOr(c.score.online_share_pct)}, ticket ${ticket(c.score)}, store margin ${pctOr(c.score.store_margin_pct)}.`
        : `${c.name}: ${c.summary}`),
      cites: [], open: cs.map((c) => c.name),
    };
  }

  // One category, maybe one metric
  if (cats.length === 1) {
    const c = cats[0];
    const pool = metric ? c.facts.filter((f) => f.metric === metric[1] || (metric[1] === "other" && f.metric === "other")) : [];
    const lead = c.score ? `${c.name} scores ${c.score.profit_score_100}/100 for EPIK Life: ${c.score.tier.toLowerCase()}.` : c.name;
    if (metric && pool.length) {
      const reason = metric[2] && c.score ? c.score.reasons[metric[2]] : null;
      const picked = pool.slice(0, 3);
      return { lines: [lead, ...(reason ? [reason] : []), ...picked.map((f) => f.value)], cites: picked.map((f) => f.src), open: [c.name], facts: picked.map((fact) => ({ where: c.name, fact })) };
    }
    return { lines: [lead, c.score?.verdict ?? c.summary, ...(c.score ? [`Market ${sizeRange(c.score)}, growth ${pctOr(c.score.cagr_pct)}, online ${pctOr(c.score.online_share_pct)}, ticket ${ticket(c.score)}.`] : [])], cites: [], open: [c.name] };
  }

  // Otherwise: the closest facts anywhere in the report, rare words counting most
  const terms = [...new Set(words(q).map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)))]; // "durables" also finds "durable"
  const all: Array<{ where: string; fact: Fact; text: string }> = [];
  for (const c of r.categories) for (const f of c.facts) all.push({ where: c.name, fact: f, text: `${c.name} ${f.value}`.toLowerCase() });
  for (const t of [...r.retail, ...r.online, ...r.companies]) for (const f of t.facts) all.push({ where: t.name, fact: f, text: `${t.name} ${f.value}`.toLowerCase() });
  const res = terms.map((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"));
  // Words found nowhere in the research don't count against a fact.
  const idf = res.map((re) => { const n = all.filter((h) => re.test(h.text)).length; return n ? Math.log((all.length + 1) / n) : 0; });
  const total = idf.reduce((a, b) => a + b, 0) || Infinity;
  const need = Math.max(1, Math.ceil(idf.filter((x) => x > 0).length * 0.6)); // most of the known words must be in the answer
  const hits = all
    .map((h) => ({ ...h, n: res.filter((re, i) => idf[i] > 0 && re.test(h.text)).length, score: res.reduce((s, re, i) => s + (re.test(h.text) ? idf[i] : 0), 0) + (metric && h.fact.metric === metric[1] ? 0.3 : 0) }))
    .filter((h) => named.length ? named.includes(h.where) || named.some((n) => entityKeys(n).some((k) => h.text.includes(k))) : true)
    .filter((h) => named.length || (h.n >= need && h.score >= total * 0.5))
    .sort((a, b) => (named.includes(b.where) ? 1 : 0) - (named.includes(a.where) ? 1 : 0) || b.score - a.score)
    .slice(0, 4);
  if (!hits.length) return { lines: ["The research doesn't cover that yet. Try a category name, a margin, a brand or a channel, for example \"store margin on ACs\" or \"which categories have the most room to grow\"."], cites: [] };
  return { lines: ["Closest findings in the research:", ...hits.map((h) => `${h.where}: ${h.fact.value}`)], cites: hits.map((h) => h.fact.src), facts: hits.map(({ where, fact }) => ({ where, fact })) };
}
