"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, Check, ChevronDown, Search, Sparkles, X } from "lucide-react";
import { EpikLogo } from "@/features/brand/epik-logo";
import {
  ask, METRIC_LABEL, pctOr, ranked, SCORE_KEYS, sizeMid, sizeRange, sizeShort, ticket, ticketShort, TIERS,
  type Answer, type Category, type Fact, type Report, type Source, type Theme,
} from "../domain";
import { count, MARKET_LABEL, money, SIGNAL_LABEL, type Market, type MarketCut, type Product, type Share, type ShelfCategory, type ShelfView } from "../shelf";

type View = "overview" | "shelf" | "categories" | "research" | "sources";
type Pick = "both" | Market;

const NAV: Array<{ id: View; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "shelf", label: "Marketplaces" },
  { id: "categories", label: "Categories" },
  { id: "research", label: "Research" },
  { id: "sources", label: "Sources" },
];

export const GROUP_TONE: Record<string, string> = {
  "Home care": "#0f766e", Kitchen: "#c2410c", "Large appliances": "#1d4ed8", Tech: "#7c3aed", "Personal care and smart home": "#a16207",
};
const TIER_TONE: Record<string, string> = { "Lead with": "#0f766e", "Add next": "#1d4ed8", "Sell as add-on": "#a16207", "Avoid for now": "#71717a" };

export function MarketApp({ report, shelf }: { report: Report; shelf: ShelfView }) {
  const [view, setView] = useState<View>("overview");
  const [open, setOpen] = useState<string | null>(null);
  const [shelfCat, setShelfCat] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const src = useMemo(() => new Map(report.sources.map((s) => [s.id, s])), [report.sources]);
  const nFacts = useMemo(() => [...report.categories, ...report.retail, ...report.online, ...report.companies].reduce((s, c) => s + c.facts.length, 0), [report]);
  const go = (v: View) => { setView(v); setOpen(null); if (v !== "shelf") setShelfCat(null); };
  const openCat = (name: string) => { setOpen(name); setView("categories"); };
  const openShelf = (name: string | null) => { setShelfCat(name); setView("shelf"); };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setAsking((a) => !a); }
      if (e.key === "Escape") setAsking(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // When the page scrolls (small screens), start each new view at the top.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo({ top: 0 });
  }, [view, open, shelfCat]);

  const cat = open ? report.categories.find((c) => c.name === open) ?? null : null;
  const ctx: Ctx = { report, shelf, src, openCat, openShelf };

  return (
    <div className="mi">
      <header className="mi-nav">
        <Link href="/" className="mi-brand" aria-label="EPIK home"><EpikLogo height={15} className="text-[#00239b]" /><span>Market Intel</span></Link>
        <nav className="mi-tabs" aria-label="Sections">
          {NAV.map((n) => <button key={n.id} type="button" aria-current={view === n.id ? "page" : undefined} onClick={() => go(n.id)}>{n.label}</button>)}
        </nav>
        <div className="mi-nav-end">
          <span className="mi-edition">{report.edition}</span>
          <button type="button" className="mi-askbtn" onClick={() => setAsking(true)}><Sparkles size={14} /><span>Ask</span><kbd>⌘K</kbd></button>
        </div>
      </header>

      <main className="mi-main">
        {view === "overview" ? <Overview {...ctx} nFacts={nFacts} /> : null}
        {view === "shelf" ? <Shelf {...ctx} pickCat={shelfCat} setPickCat={setShelfCat} /> : null}
        {view === "categories" ? (cat ? <CategoryView {...ctx} c={cat} back={() => setOpen(null)} /> : <Categories {...ctx} />) : null}
        {view === "research" ? <Research {...ctx} /> : null}
        {view === "sources" ? <Sources {...ctx} /> : null}
      </main>

      <AskPanel {...ctx} open={asking} onClose={() => setAsking(false)} />
    </div>
  );
}

type Ctx = { report: Report; shelf: ShelfView; src: Map<number, Source>; openCat: (name: string) => void; openShelf: (name: string | null) => void };

/* ---------------- small pieces ---------------- */

function Cite({ id, src }: { id: number; src: Map<number, Source> }) {
  const s = src.get(id);
  if (!s) return null;
  const label = `${s.publisher || "Source"}${s.date ? `, ${s.date.slice(0, 7)}` : ""}`;
  return s.url
    ? <a className="mi-cite" href={s.url} target="_blank" rel="noreferrer" title={`${s.title}\n${label}`}>{id}</a>
    : <span className="mi-cite" title={`${s.title}\n${label}`}>{id}</span>;
}

function Head({ title, lede, right }: { title: ReactNode; lede?: ReactNode; right?: ReactNode }) {
  return (
    <header className="mi-head">
      <div className="mi-head-text"><h1>{title}</h1>{lede ? <p>{lede}</p> : null}</div>
      {right ? <div className="mi-head-right">{right}</div> : null}
    </header>
  );
}

function Card({ title, sub, aside, children, className = "" }: { title?: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mi-card ${className}`}>
      {title ? <div className="mi-card-head"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{aside}</div> : null}
      <div className="mi-card-body">{children}</div>
    </section>
  );
}

function Tier({ t }: { t?: string }) {
  if (!t) return <span className="mi-tier is-none">Not scored</span>;
  const tone = TIER_TONE[t] ?? "#71717a";
  return <span className="mi-tier" style={{ color: tone, background: `${tone}12` }}>{t}</span>;
}

function Dot({ group }: { group: string }) {
  return <i className="mi-dot" style={{ background: GROUP_TONE[group] ?? "#a1a1aa" }} />;
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="mi-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

function FactRow({ f, src, where }: { f: Fact; src: Map<number, Source>; where?: string }) {
  return (
    <li className="mi-fact">
      <div className="mi-fact-meta">
        <b>{where ?? METRIC_LABEL[f.metric] ?? f.metric}</b>
        {f.year ? <span>{f.year}</span> : null}
        {f.estimate ? <span className="mi-est">estimate</span> : null}
      </div>
      <p>{f.value} <Cite id={f.src} src={src} /></p>
    </li>
  );
}

const pct = (x: number) => `${x >= 0.995 ? 100 : x < 0.005 && x > 0 ? "<1" : Math.round(x * 100)}%`;

/** Share bars: one row per label, the bar scaled to the biggest row, the number is the share of all demand. */
function Bars({ rows, tone = "var(--accent)", onPick, max: cap }: { rows: Share[]; tone?: string; onPick?: (label: string) => void; max?: number }) {
  const shown = rows.filter((r) => r.n > 0).slice(0, cap ?? rows.length);
  const max = Math.max(0.0001, ...shown.map((r) => r.share));
  if (!shown.length) return <p className="mi-empty">No data yet.</p>;
  return (
    <ul className="mi-bars">
      {shown.map((r) => (
        <li key={r.label} className={onPick ? "is-click" : ""} onClick={onPick ? () => onPick(r.label) : undefined} title={`${r.label}: ${pct(r.share)} of demand, ${r.n} products${r.median ? `, typical ${money(r.median)}` : ""}`}>
          <span className="mi-bars-l">{r.label}</span>
          <span className="mi-bars-t"><i style={{ width: `${(r.share / max) * 100}%`, background: tone }} /></span>
          <b>{pct(r.share)}</b>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- overview ---------------- */

function Overview({ report, shelf, openCat, openShelf, nFacts }: Ctx & { nFacts: number }) {
  const scored = ranked(report.categories).filter((c) => c.score);
  const top = scored.slice(0, 8);
  const online = [...shelf.categories].map((c) => ({ c, units: c.amazon?.units ?? null, ratings: c.flipkart?.ratings ?? c.amazon?.ratings ?? 0 }))
    .sort((a, b) => (b.units ?? -1) - (a.units ?? -1) || b.ratings - a.ratings).slice(0, 6);
  const nProducts = shelf.categories.reduce((s, c) => s + (c.amazon?.count ?? 0) + (c.flipkart?.count ?? 0), 0);
  return (
    <div className="mi-page">
      <Head
        title="Where EPIK Life can make money"
        lede={<>Which categories a demo-and-install partner should bring into multi-brand stores, scored for profit. {report.categories.length} categories, {nFacts} cited facts, {count(nProducts)} marketplace listings.</>}
      />
      <div className="mi-grid mi-ov">
        <Card title="The big calls" sub="From the research" className="mi-calls-card">
          <ol className="mi-calls">{report.bigCalls.map((c, i) => <li key={i}>{c}</li>)}</ol>
        </Card>
        <Card title="Opportunity map" sub="Up and right is better for EPIK Life. Bubble size is market size." className="mi-map-card">
          <OpportunityMap cats={scored} openCat={openCat} />
        </Card>
        <Card title="Lead with" sub="Profit score out of 100" className="mi-top-card">
          <ol className="mi-rank-list">
            {top.map((c, i) => (
              <li key={c.name}>
                <button type="button" onClick={() => openCat(c.name)}>
                  <span className="mi-num">{i + 1}</span>
                  <span className="mi-rank-name"><Dot group={c.group} />{short(c.name)}</span>
                  <b>{c.score!.profit_score_100}</b>
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Selling most online" sub={online[0]?.units != null ? "Amazon units bought last month" : "Ratings on the top listings"} className="mi-online-card" aside={<button type="button" className="mi-link" onClick={() => openShelf(null)}>All</button>}>
          <ol className="mi-rank-list">
            {online.map(({ c, units, ratings }, i) => (
              <li key={c.name}>
                <button type="button" onClick={() => openShelf(c.name)}>
                  <span className="mi-num">{i + 1}</span>
                  <span className="mi-rank-name">{short(c.name)}</span>
                  <b>{units != null ? count(units) : count(ratings)}</b>
                </button>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

const PAD = { l: 30, r: 16, t: 12, b: 30 };

/** Scatter of every scored category: fit for a demo-and-store partner (x) against money per sale (y), bubble by market size. */
function OpportunityMap({ cats, openCat }: { cats: Category[]; openCat: (n: string) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [{ W, H }, setSize] = useState({ W: 640, H: 300 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ W: Math.max(300, Math.round(e.contentRect.width)), H: Math.max(200, Math.round(e.contentRect.height)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pts = useMemo(() => {
    const seen = new Map<string, number>();
    const maxS = Math.max(1, ...cats.map((c) => sizeMid(c.score) ?? 0));
    return cats.map((c) => {
      const s = c.score!.scores;
      const fx = s.demo_edge + s.store_fit + s.install_service; // 3..15
      const fy = s.margin + s.ticket; // 2..10
      const key = `${fx}|${fy}`;
      const k = seen.get(key) ?? 0;
      seen.set(key, k + 1);
      const ang = k * 2.4, rr = k ? 7 + 4 * Math.sqrt(k) : 0; // spread ties in a small spiral
      const x = PAD.l + ((fx - 3) / 12) * (W - PAD.l - PAD.r) + Math.cos(ang) * rr;
      const y = H - PAD.b - ((fy - 2) / 8) * (H - PAD.t - PAD.b) + Math.sin(ang) * rr;
      const size = sizeMid(c.score);
      return { c, x, y, r: size ? 4 + 15 * Math.sqrt(size / maxS) : 4 };
    });
  }, [cats, W, H]);
  const h = pts.find((p) => p.c.name === hover);
  const labels = useMemo(() => {
    const want = new Set(cats.slice(0, 8).map((c) => c.name));
    if (hover) want.add(hover);
    const placed: Array<{ name: string; x: number; y: number; w: number; left: boolean }> = [];
    for (const p of pts.filter((q) => want.has(q.c.name)).sort((a, b) => a.y - b.y)) {
      const w = short(p.c.name).length * 6.2;
      const left = p.x + p.r + 6 + w > W - PAD.r;
      const x0 = left ? p.x - p.r - 6 - w : p.x + p.r + 6;
      let y = p.y + 4;
      for (let i = 0; i < 8 && placed.some((o) => Math.abs(o.y - y) < 14 && x0 < (o.left ? o.x : o.x + o.w) && x0 + w > (o.left ? o.x - o.w : o.x)); i++) y += 14;
      placed.push({ name: p.c.name, x: left ? p.x - p.r - 6 : p.x + p.r + 6, y, w, left });
    }
    return new Map(placed.map((l) => [l.name, l]));
  }, [pts, cats, hover, W]);
  return (
    <div className="mi-map">
      <div className="mi-map-box" ref={box}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Opportunity map">
          <rect x={PAD.l + (W - PAD.l - PAD.r) / 2} y={PAD.t} width={(W - PAD.l - PAD.r) / 2} height={(H - PAD.t - PAD.b) / 2} className="mi-map-zone" rx="8" />
          <text x={W - PAD.r - 10} y={PAD.t + 18} textAnchor="end" className="mi-map-zone-t">Best for EPIK Life</text>
          {[0, 0.5, 1].map((f) => <line key={`x${f}`} x1={PAD.l + f * (W - PAD.l - PAD.r)} x2={PAD.l + f * (W - PAD.l - PAD.r)} y1={PAD.t} y2={H - PAD.b} className="mi-map-grid" />)}
          {[0, 0.5, 1].map((f) => <line key={`y${f}`} y1={PAD.t + f * (H - PAD.t - PAD.b)} y2={PAD.t + f * (H - PAD.t - PAD.b)} x1={PAD.l} x2={W - PAD.r} className="mi-map-grid" />)}
          <text x={PAD.l} y={H - 8} className="mi-map-axis">Online wins</text>
          <text x={W - PAD.r} y={H - 8} textAnchor="end" className="mi-map-axis">Demo and install decide the sale →</text>
          <text x={12} y={H - PAD.b} className="mi-map-axis" transform={`rotate(-90 12 ${H - PAD.b})`}>More money per sale →</text>
          {pts.map((p) => (
            <g key={p.c.name} className={`mi-pt${hover === p.c.name ? " is-on" : ""}${hover && hover !== p.c.name ? " is-dim" : ""}`} onMouseEnter={() => setHover(p.c.name)} onMouseLeave={() => setHover(null)} onClick={() => openCat(p.c.name)}>
              <circle cx={p.x} cy={p.y} r={p.r} style={{ fill: GROUP_TONE[p.c.group], stroke: GROUP_TONE[p.c.group] }} />
              {labels.has(p.c.name) ? <text x={labels.get(p.c.name)!.x} y={labels.get(p.c.name)!.y} textAnchor={labels.get(p.c.name)!.left ? "end" : "start"} className="mi-pt-label">{short(p.c.name)}</text> : null}
            </g>
          ))}
        </svg>
        {h ? (
          <div className={`mi-map-tip${h.y < 110 ? " is-below" : ""}`} style={{ left: Math.min(Math.max(h.x, 120), W - 120), top: h.y < 110 ? h.y + h.r : h.y - h.r }}>
            <b>{h.c.name}</b>
            <span>{h.c.score!.profit_score_100}/100 · {h.c.score!.tier}</span>
            <span>Market {sizeRange(h.c.score)} · online {pctOr(h.c.score!.online_share_pct)}</span>
            <span>Ticket {ticket(h.c.score)} · store margin {pctOr(h.c.score!.store_margin_pct)}</span>
          </div>
        ) : null}
      </div>
      <div className="mi-legend">{Object.entries(GROUP_TONE).map(([g, t]) => <span key={g}><i style={{ background: t }} />{g}</span>)}</div>
    </div>
  );
}

const SHORT: Record<string, string> = {
  "Robot vacuum cleaners": "Robot vacuums", "Cordless stick vacuums": "Stick vacuums", "Wet-dry floor washers": "Floor washers",
  "Water purifiers (RO/UV)": "Water purifiers", "Mixer grinders and juicers": "Mixers and juicers", "Microwave ovens and OTGs": "Microwaves and OTGs",
  "Kitchen chimneys and built-in hobs": "Chimneys and hobs", "Smart / multi cookers (Thermomix-type included)": "Smart cookers",
  "Washing machines and dryers": "Washing machines", "Air conditioners": "ACs", "BLDC ceiling fans": "BLDC fans", "Water heaters / geysers": "Geysers",
  "Soundbars and home theatre": "Soundbars", "Smartphones (overall)": "Phones", "Smartphones - premium (above Rs 30,000)": "Premium phones",
  "Laptops (PCs)": "Laptops", "Smartwatches and fitness bands": "Smartwatches", "TWS earbuds and headphones": "Earbuds",
  "Bluetooth and smart speakers": "Speakers", "Cameras and action cameras": "Cameras", "Hair dryers and stylers": "Hair dryers",
  "Trimmers and shavers": "Trimmers", "Massagers and massage chairs": "Massage chairs", "Smart door locks": "Smart locks",
  "Home security cameras and video doorbells": "Security cameras", "Home fitness equipment (treadmills etc.)": "Home fitness",
};

function short(n: string): string {
  return SHORT[n] ?? n.replace(/ \(.*\)$/, "");
}

/* ---------------- marketplaces ---------------- */

const PICKS: Array<[Pick, string]> = [["both", "Both"], ["amazon", "Amazon"], ["flipkart", "Flipkart"]];
const fmtDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);

function Shelf({ shelf, report, openCat, pickCat, setPickCat }: Ctx & { pickCat: string | null; setPickCat: (n: string | null) => void }) {
  const [mk, setMk] = useState<Pick>("both");
  const c = pickCat ? shelf.categories.find((x) => x.name === pickCat) ?? null : null;
  const read = [shelf.readAt.amazon ? `Amazon ${fmtDate(shelf.readAt.amazon)}` : null, shelf.readAt.flipkart ? `Flipkart ${fmtDate(shelf.readAt.flipkart)}` : null].filter(Boolean).join(" · ");
  const have: Pick[] = ["both", ...(shelf.categories.some((x) => x.amazon) ? ["amazon" as const] : []), ...(shelf.categories.some((x) => x.flipkart) ? ["flipkart" as const] : [])];
  return (
    <div className="mi-page">
      <Head
        title={c ? short(c.name) : "What sells online"}
        lede={c ? <>Amazon and Flipkart listings for {c.name.toLowerCase()}: who sells, at what price, which types, and what to stock. Read {read}.</> : <>Best sellers and the top search results on Amazon.in and Flipkart, per category. Read {read}. Click a category to see its products, brands and prices.</>}
        right={
          <div className="mi-head-tools">
            <CategoryPicker cats={shelf.categories} value={pickCat} onChange={setPickCat} />
            <Seg label="Marketplace" value={mk} onChange={setMk} options={PICKS.filter(([v]) => have.includes(v))} />
          </div>
        }
      />
      {c ? <ShelfOne c={c} mk={mk} research={report.categories.find((x) => x.name === c.name) ?? null} openCat={openCat} /> : <ShelfAll shelf={shelf} mk={mk} open={setPickCat} />}
    </div>
  );
}

function CategoryPicker({ cats, value, onChange }: { cats: ShelfCategory[]; value: string | null; onChange: (n: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", on);
    return () => window.removeEventListener("mousedown", on);
  }, [open]);
  const list = cats.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => short(a.name).localeCompare(short(b.name)));
  const pick = (n: string | null) => { onChange(n); setOpen(false); setQ(""); };
  return (
    <div className="mi-picker" ref={box}>
      <button type="button" className="mi-picker-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{value ? short(value) : "All categories"}</span><ChevronDown size={14} />
      </button>
      {open ? (
        <div className="mi-picker-pop">
          <label className="mi-search is-flat"><Search size={14} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a category" /></label>
          <ul>
            {!q ? <li><button type="button" onClick={() => pick(null)}>{!value ? <Check size={13} /> : <i />}All categories</button></li> : null}
            {list.map((c) => <li key={c.name}><button type="button" onClick={() => pick(c.name)}>{value === c.name ? <Check size={13} /> : <i />}{short(c.name)}</button></li>)}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

type Col = "units" | "value" | "ratings" | "median" | "top";

function ShelfAll({ shelf, mk, open }: { shelf: ShelfView; mk: Pick; open: (n: string) => void }) {
  const hasUnits = shelf.categories.some((c) => c.amazon?.units != null);
  const [sort, setSort] = useState<Col>(hasUnits ? "units" : "ratings");
  const cut = (c: ShelfCategory) => (mk === "flipkart" ? c.flipkart : mk === "amazon" ? c.amazon : c.amazon ?? c.flipkart);
  const rows = shelf.categories.filter((c) => mk === "both" || cut(c)).map((c) => ({
    c, units: c.amazon?.units ?? null, value: c.amazon?.value ?? null,
    ratings: (mk !== "amazon" ? c.flipkart?.ratings ?? 0 : 0) + (mk !== "flipkart" ? c.amazon?.ratings ?? 0 : 0),
    median: cut(c)?.median ?? null, top: cut(c)?.pareto.share ?? null,
    brand: (mk === "both" ? c.both.brands : cut(c)?.brands ?? [])[0], type: (mk === "both" ? c.both.subtypes : cut(c)?.subtypes ?? [])[0],
  }));
  const val = (r: (typeof rows)[number]) => (sort === "units" ? r.units ?? -1 : sort === "value" ? r.value ?? -1 : sort === "ratings" ? r.ratings : sort === "median" ? r.median ?? -1 : r.top ?? -1);
  rows.sort((a, b) => val(b) - val(a) || a.c.name.localeCompare(b.c.name));
  const nProducts = shelf.categories.reduce((s, c) => s + (c.amazon?.count ?? 0) + (c.flipkart?.count ?? 0), 0);
  const units = shelf.categories.reduce((s, c) => s + (c.amazon?.units ?? 0), 0);
  const value = shelf.categories.reduce((s, c) => s + (c.amazon?.value ?? 0), 0);
  const th = (k: Col, label: string, hint: string) => <th title={hint}><button type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>{label}</button></th>;
  return (
    <div className="mi-grid mi-shelf-all">
      <div className="mi-kpis">
        <div><span>Categories read</span><b>{shelf.categories.length}</b></div>
        <div><span>Products read</span><b>{count(nProducts)}</b></div>
        <div><span>Bought last month on Amazon</span><b>{units ? `${count(units)}+` : "-"}</b><small>{units ? "units, from Amazon's badges" : "badges still being read"}</small></div>
        <div><span>Worth, at listed prices</span><b>{value ? `${money(value)}+` : "-"}</b><small>{value ? "a month, the products read only" : ""}</small></div>
      </div>
      <Card title="Top categories" sub="Click a row for its products, brands, prices and what to stock" className="mi-fill mi-table-card">
        <div className="mi-table-wrap">
          <table className="mi-table">
            <thead><tr>
              <th>Category</th>
              {th("units", "Bought / month", "Amazon units bought last month, from its badges")}
              {th("value", "Worth / month", "Units times listed price")}
              {th("ratings", "Ratings", "Ratings on the products read: lifetime popularity")}
              {th("median", "Typical price", "Median price of the products read")}
              {th("top", "Top 20% share", "Share of demand taken by the top fifth of products")}
              <th>Leading brand</th><th>Leading type</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.name} onClick={() => open(r.c.name)}>
                  <td title={r.c.name}><b className="mi-td-name">{short(r.c.name)}</b></td>
                  <td>{r.units != null ? `${count(r.units)}+` : "-"}</td>
                  <td>{r.value != null ? money(r.value) : "-"}</td>
                  <td>{r.ratings ? count(r.ratings) : "-"}</td>
                  <td>{money(r.median)}</td>
                  <td>{r.top != null ? pct(r.top) : "-"}</td>
                  <td>{r.brand ? <>{r.brand.label} <small>{pct(r.brand.share)}</small></> : "-"}</td>
                  <td className="mi-td-muted">{r.type && r.type.label !== "All" ? r.type.label : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Brands that lead" sub={shelf.brands.some((b) => b.value) ? "By Amazon sales value across categories" : "Categories where the brand is number one"} className="mi-brands-card">
        <ol className="mi-rank-list is-dense">
          {shelf.brands.slice(0, 14).map((b, i) => (
            <li key={b.brand}><div className="mi-rank-row"><span className="mi-num">{i + 1}</span><span className="mi-rank-name">{b.brand}</span><small>{b.value ? (b.leads ? `leads ${b.leads}` : `${b.categories} cat.`) : ""}</small><b>{b.value ? money(b.value) : b.leads}</b></div></li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function signalText(p: Product, cut: MarketCut | null): string {
  if (p.bought) return `${count(p.bought)}+ bought`;
  if (p.ratings) return `${count(p.ratings)} ratings`;
  return cut?.signal === "rank" ? `#${p.rank}` : "-";
}

function ShelfOne({ c, mk, research, openCat }: { c: ShelfCategory; mk: Pick; research: Category | null; openCat: (n: string) => void }) {
  const cuts = [c.amazon, c.flipkart].filter((x): x is MarketCut => !!x);
  const one = mk === "amazon" ? c.amazon : mk === "flipkart" ? c.flipkart : null;
  const view = mk === "both" ? c.both : one ? { brands: one.brands, bands: one.bands, subtypes: one.subtypes } : { brands: [], bands: [], subtypes: [] };
  const products = mk === "both" ? cuts.flatMap((x) => x.products).sort((a, b) => b.share - a.share) : one?.products ?? [];
  const shown = mk === "both" ? cuts : one ? [one] : [];
  const nTop = shown.reduce((s, x) => s + x.pareto.top, 0);
  const notes = shown.map((x) => x.left ? `${MARKET_LABEL[x.market]}: ${x.left} accessories or other products left out.` : "").filter(Boolean);
  if (!shown.length) return <Card><p className="mi-empty is-big">{MARKET_LABEL[mk as Market]} was not read for this category.</p></Card>;
  return (
    <div className="mi-grid mi-shelf-one">
      <div className="mi-col">
        <Card title="What to stock" sub="The range that covers most of what people buy" className="mi-plan-card">
          <ul className="mi-plan">{c.plan.map((l, i) => { const [k, ...rest] = l.split(": "); return <li key={i}><b>{k}</b><span>{rest.join(": ")}</span></li>; })}</ul>
          {research?.score ? <button type="button" className="mi-link" onClick={() => openCat(research.name)}>Market case: {research.score.profit_score_100}/100, {research.score.tier.toLowerCase()} →</button> : null}
        </Card>
        <Card title="Price bands" sub="Share of demand in each price range">
          <Bars rows={view.bands} tone="var(--ink)" />
        </Card>
      </div>
      <Card
        title="The top 20% of products"
        sub={shown.map((x) => `${MARKET_LABEL[x.market]}: ${x.pareto.top} of ${x.count} take ${pct(x.pareto.share)} (${SIGNAL_LABEL[x.signal]})`).join(" · ")}
        className="mi-products-card"
      >
        <ol className="mi-products">
          {products.slice(0, Math.max(nTop, 10)).map((p, i) => (
            <li key={`${p.market}-${i}-${p.title}`} className={i < nTop ? "is-top" : ""}>
              <span className="mi-num">{i + 1}</span>
              <div className="mi-prod">
                {p.url ? <a href={p.url} target="_blank" rel="noreferrer" title={p.title}>{p.title}</a> : <span title={p.title}>{p.title}</span>}
                <small>{p.brand} · {p.subtype !== "All" ? `${p.subtype} · ` : ""}{p.rating ? `${p.rating}★ · ` : ""}{signalText(p, p.market === "amazon" ? c.amazon : c.flipkart)}</small>
              </div>
              <span className={`mi-mk is-${p.market}`} title={MARKET_LABEL[p.market]}>{p.market === "amazon" ? "A" : "F"}</span>
              <b>{money(p.price)}</b>
            </li>
          ))}
        </ol>
        {notes.length ? <p className="mi-note">{notes.join(" ")}</p> : null}
      </Card>
      <div className="mi-col">
        <Card title="Brands" sub="Share of demand">
          <Bars rows={view.brands} max={7} />
        </Card>
        <Card title="Types" sub="What kind of product sells">
          <Bars rows={view.subtypes.filter((s) => s.label !== "All")} tone="#0f766e" max={6} />
        </Card>
      </div>
    </div>
  );
}

/* ---------------- all categories (research) ---------------- */

type SortKey = "score" | "size" | "growth" | "online" | "ticket" | "margin";

function Categories({ report, openCat }: Ctx) {
  const [group, setGroup] = useState<string>("all");
  const [tier, setTier] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("score");
  const groups = [...new Set(report.categories.map((c) => c.group))];
  const val = (c: Category): number => {
    const s = c.score;
    if (!s) return -1;
    if (sort === "score") return s.profit_score;
    if (sort === "size") return sizeMid(s) ?? -1;
    if (sort === "growth") return s.cagr_pct ?? -1;
    if (sort === "online") return -(s.online_share_pct ?? 101);
    if (sort === "ticket") return s.ticket_high ?? s.ticket_low ?? -1;
    return s.store_margin_pct ?? -1;
  };
  const rows = report.categories.filter((c) => (group === "all" || c.group === group) && (!tier || c.score?.tier === tier)).sort((a, b) => val(b) - val(a) || a.name.localeCompare(b.name));
  const th = (k: SortKey, label: string) => <th><button type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>{label}</button></th>;
  return (
    <div className="mi-page">
      <Head title="Categories" lede="Every category we researched, scored for a demo-and-install partner. Click one for the full case and the evidence." right={
        <Seg label="Group" value={group} onChange={setGroup} options={[["all", "All"], ...groups.map((g): [string, string] => [g, g === "Personal care and smart home" ? "Personal care" : g === "Large appliances" ? "Large" : g])]} />
      } />
      <div className="mi-tierbar">
        {TIERS.map((t) => <button key={t} type="button" aria-pressed={tier === t} onClick={() => setTier(tier === t ? null : t)}><Tier t={t} /><span>{report.categories.filter((c) => c.score?.tier === t).length}</span></button>)}
      </div>
      <Card className="mi-fill mi-table-card">
        <div className="mi-table-wrap">
          <table className="mi-table">
            <thead><tr><th>Category</th>{th("score", "Profit score")}<th>Tier</th>{th("size", "Market size")}{th("growth", "Growth a year")}{th("online", "Sold online")}{th("ticket", "Typical ticket")}{th("margin", "Store margin")}<th>Leading brands</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.name} onClick={() => openCat(c.name)}>
                  <td title={c.name}><span className="mi-td-name"><Dot group={c.group} />{short(c.name)}</span></td>
                  <td>{c.score ? <span className="mi-score"><span className="mi-meter"><i style={{ width: `${c.score.profit_score_100}%` }} /></span><b>{c.score.profit_score_100}</b></span> : "-"}</td>
                  <td><Tier t={c.score?.tier} /></td>
                  <td>{c.score ? sizeShort(c.score) : "-"}</td>
                  <td>{pctOr(c.score?.cagr_pct, "-")}</td>
                  <td>{pctOr(c.score?.online_share_pct, "-")}</td>
                  <td>{c.score ? ticketShort(c.score) : "-"}</td>
                  <td>{pctOr(c.score?.store_margin_pct, "-")}</td>
                  <td className="mi-td-muted" title={c.brands.join(", ")}>{c.brands.slice(0, 2).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------- one category ---------------- */

function CategoryView({ c, src, back, shelf, openShelf }: Ctx & { c: Category; back: () => void }) {
  const metrics = [...new Set(c.facts.map((f) => f.metric))];
  const [metric, setMetric] = useState<string | null>(null);
  const facts = metric ? c.facts.filter((f) => f.metric === metric) : c.facts;
  const s = c.score;
  const sc = shelf.categories.find((x) => x.name === c.name) ?? null;
  const nums: Array<[string, string]> = s ? [
    ["Market size", `${sizeRange(s)}${s.size_year ? ` (${s.size_year})` : ""}`],
    ["Growth a year", s.cagr_range ? `${pctOr(s.cagr_pct)} (${s.cagr_range})` : pctOr(s.cagr_pct)],
    ["Homes that own one", pctOr(s.penetration_pct)],
    ["Sold online", pctOr(s.online_share_pct)],
    ["Typical ticket", ticket(s)],
    ["Store margin", pctOr(s.store_margin_pct)],
  ] : [];
  return (
    <div className="mi-page">
      <Head
        title={<><button type="button" className="mi-back" onClick={back} aria-label="All categories"><ArrowLeft size={16} /></button>{c.name}</>}
        lede={s?.verdict ?? c.summary}
        right={s ? <div className="mi-bigscore"><b>{s.profit_score_100}</b><span>/100</span><Tier t={s.tier} /></div> : <Tier />}
      />
      <div className="mi-grid mi-cat">
        <Card title="Why this score" sub={s ? "Each out of 5, weighted for profit" : undefined} className="mi-why">
          {s ? (
            <ul className="mi-why-list">
              {SCORE_KEYS.map((k) => (
                <li key={k.key}>
                  <div className="mi-why-top"><span>{k.label}{k.weight > 1 ? <small> ×{k.weight}</small> : null}</span><span className="mi-pips">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= s.scores[k.key] ? "is-on" : ""} />)}</span></div>
                  <p>{s.reasons[k.key]}{s.confidence[k.key] === "low" ? <em> Thin evidence.</em> : null}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mi-empty">Not scored yet. The research is in the evidence list.</p>}
        </Card>
        <Card title="Evidence" sub={`${c.facts.length} facts, each with its source`} className="mi-evidence">
          <div className="mi-chips">
            <button type="button" aria-pressed={!metric} onClick={() => setMetric(null)}>All</button>
            {metrics.map((m) => <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(metric === m ? null : m)}>{METRIC_LABEL[m] ?? m}</button>)}
          </div>
          <ul className="mi-facts">{facts.map((f, i) => <FactRow key={i} f={f} src={src} />)}</ul>
        </Card>
        <div className="mi-col">
          {nums.length ? (
            <Card title="Key numbers">
              <dl className="mi-nums">{nums.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </Card>
          ) : null}
          <Card title="Online shelf" sub={sc ? "Top sellers on Amazon and Flipkart" : "Leading brands"} className="mi-mini-shelf" aside={sc ? <button type="button" className="mi-link" onClick={() => openShelf(c.name)}>Open →</button> : null}>
            {sc ? (
              <ol className="mi-products is-mini">
                {sc.heroes.slice(0, 5).map((p, i) => (
                  <li key={i}><span className="mi-num">{i + 1}</span><div className="mi-prod"><span title={p.title}>{p.title}</span><small>{p.brand} · {MARKET_LABEL[p.market]}</small></div><b>{money(p.price)}</b></li>
                ))}
              </ol>
            ) : <div className="mi-tags">{c.brands.map((b) => <span key={b}>{b}</span>)}</div>}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ---------------- research: store economics, online, companies ---------------- */

type Topic = "retail" | "online" | "companies";

function Research({ report, src }: Ctx) {
  const [topic, setTopic] = useState<Topic>("retail");
  const [pick, setPick] = useState(0);
  const items: Theme[] = topic === "retail" ? report.retail : topic === "online" ? report.online : report.companies;
  const lede = topic === "retail" ? "How multi-brand stores make money today, and where a demo, install and finance partner fits."
    : topic === "online" ? "What moved online, what stayed in stores, and why." : "Brand and retailer financials, and what stores earn per category.";
  const t = items[Math.min(pick, items.length - 1)];
  return (
    <div className="mi-page">
      <Head title="Research" lede={lede} right={
        <Seg label="Topic" value={topic} onChange={(v) => { setTopic(v); setPick(0); }} options={[["retail", "Store economics"], ["online", "Online and quick commerce"], ["companies", `Companies (${report.companies.length})`]]} />
      } />
      {!t ? <p className="mi-empty is-big">This part of the research is still being gathered.</p> : (
        <div className="mi-grid mi-themes">
          <Card className="mi-theme-list">
            <ul>{items.map((x, i) => <li key={x.name}><button type="button" aria-current={i === pick ? "true" : undefined} onClick={() => { setPick(i); requestAnimationFrame(() => { const el = document.querySelector(".mi-theme-body"); if (el && el.getBoundingClientRect().top > window.innerHeight) el.scrollIntoView({ block: "start" }); }); }}><b>{x.name}</b><span>{x.facts.length} facts</span></button></li>)}</ul>
          </Card>
          <Card title={t.name} sub={t.brands.length ? t.brands.slice(0, 6).join(", ") : undefined} className="mi-theme-body">
            {t.summary ? <p className="mi-summary">{t.summary}</p> : null}
            <ul className="mi-facts">{t.facts.map((f, i) => <FactRow key={i} f={f} src={src} />)}</ul>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ---------------- sources ---------------- */

function Sources({ report }: Ctx) {
  const [q, setQ] = useState("");
  const uses = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of [...report.categories, ...report.retail, ...report.online, ...report.companies]) for (const f of c.facts) m.set(f.src, (m.get(f.src) ?? 0) + 1);
    return m;
  }, [report]);
  const list = report.sources.filter((s) => !q || `${s.publisher} ${s.title}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mi-page">
      <Head title="Sources" lede={`${report.sources.length} sources behind ${[...uses.values()].reduce((a, b) => a + b, 0)} facts. The number in each citation matches the number here.`} right={
        <label className="mi-search"><Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search publisher or title" /></label>
      } />
      <Card className="mi-fill mi-table-card">
        <div className="mi-table-wrap">
          <table className="mi-table is-sources">
            <thead><tr><th>#</th><th>Publisher</th><th>Title</th><th>Date</th><th>Facts</th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id} onClick={() => s.url && window.open(s.url, "_blank", "noopener")}>
                <td>{s.id}</td><td>{s.publisher}</td><td className="mi-td-title">{s.title}</td><td>{s.date}</td><td>{uses.get(s.id) ?? 0}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------- Ask ---------------- */

type Turn = { q: string; a: Answer };

const SUGGEST = [
  "Which categories should we lead with?",
  "Where is the store margin highest?",
  "Compare dishwashers and chimneys",
  "Croma category mix",
  "What should we avoid?",
  "Store margin on small appliances",
];

function AskPanel({ report, src, openCat, open, onClose }: Ctx & { open: boolean; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns]);
  const send = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setTurns((ts) => [...ts, { q: t, a: ask(report, t) }]);
    setQ("");
  };
  return (
    <>
      <div className={`mi-scrim${open ? " is-open" : ""}`} onClick={onClose} aria-hidden />
      <aside className={`mi-ask${open ? " is-open" : ""}`} aria-label="Ask Market Intel" aria-hidden={!open}>
        <div className="mi-ask-head">
          <div><h2><Sparkles size={15} />Ask Market Intel</h2><p>Answers come only from the cited research.</p></div>
          <button type="button" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="mi-ask-body">
          {!turns.length ? (
            <div className="mi-ask-empty">
              <p className="mi-ask-hello">What do you want to know?</p>
              <div className="mi-suggest">{SUGGEST.map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}</div>
            </div>
          ) : turns.map((t, i) => (
            <div key={i} className="mi-turn">
              <p className="mi-you">{t.q}</p>
              <div className="mi-ans">
                {t.a.lines.map((l, j) => <p key={j}>{l}</p>)}
                {t.a.cites.length ? <p className="mi-ans-cites">Sources {[...new Set(t.a.cites)].map((id) => <Cite key={id} id={id} src={src} />)}</p> : null}
                {t.a.open?.length ? <div className="mi-ans-open">{t.a.open.slice(0, 6).map((n) => <button key={n} type="button" onClick={() => { openCat(n); onClose(); }}>Open {short(n)}</button>)}</div> : null}
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
        <form className="mi-composer" onSubmit={(e) => { e.preventDefault(); send(q); }}>
          <textarea ref={box} value={q} rows={2} placeholder="Ask about a category, a margin, a brand…" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(q); } }} />
          <button type="submit" aria-label="Ask" disabled={!q.trim()}><ArrowUp size={16} /></button>
        </form>
      </aside>
    </>
  );
}
