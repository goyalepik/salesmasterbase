"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { EpikLogo } from "@/features/brand/epik-logo";
import { applyFilter, daily, groupBy, hasPnl, lastDay, monthKey, pnl, sameDays, totals, trends, waterfall, type Filter, type FilterKey, type Group, type Line, type Snapshot } from "../domain";
import { dayLabel, int, money, pct, rupees, weekday } from "./fmt";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "pnl", label: "P&L" },
  { id: "categories", label: "Categories" },
  { id: "team", label: "Team" },
  { id: "customers", label: "Customers" },
  { id: "delivery", label: "Delivery and cash" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const FILTER_NAMES: Record<FilterKey, string> = { cat: "Category", hub: "Hub", channel: "Channel", poc: "Seller", brand: "Brand" };

export function IsmApp({ snaps }: { snaps: Snapshot[] }) {
  const [month, setMonth] = useState(snaps[0].month);
  const at = Math.max(0, snaps.findIndex((s) => s.month === month)), snap = snaps[at], before = snaps[at + 1] ?? null;
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState<Filter>({});
  const ls = useMemo(() => applyFilter(snap.lines, filter), [snap.lines, filter]);
  const until = useMemo(() => lastDay(snap), [snap]);
  const old = useMemo(() => (before ? applyFilter(sameDays(before, until), filter) : null), [before, until, filter]);
  const whole = Object.keys(filter).length === 0;
  const t = useMemo(() => totals(ls), [ls]);
  const pick = (key: FilterKey, value: string) => setFilter((f) => (f[key] === value ? omit(f, key) : { ...f, [key]: value }));
  const ctx: Ctx = { snap, ls, t, whole, pick, filter, old, oldName: before?.month.split(" ")[0] ?? "" };
  // The opening animation (welcome screen, then the cards rise in) runs once per visit, not on every tab switch.
  const [intro, setIntro] = useState(true);
  useEffect(() => { const id = setTimeout(() => setIntro(false), 3400); return () => clearTimeout(id); }, []);

  return (
    <div className={`ism${intro ? " is-intro" : ""}`}>
      <Splash month={snaps[0].month} />
      <div className="ism-page">
        <header className="ism-head">
          <div className="ism-top">
            <Link href="/" className="ism-brand" aria-label="EPIK home">
              <EpikLogo height={18} className="text-[#00239b]" />
              <span className="ism-we">We are EPIK</span>
            </Link>
            <span className="ism-slash" aria-hidden>/</span>
            <span className="ism-crumb">Intelligent Sales Monitoring</span>
            <span className="ism-months" role="group" aria-label="Month">{[...snaps].reverse().map((s) => <button key={s.month} type="button" aria-pressed={s === snap} onClick={() => { setMonth(s.month); setFilter({}); }}>{s.month}</button>)}</span>
            <span className="ism-top-right">
              <span className="ism-badge">Sales up to {dayLabel(until)}</span>
              <span className="ism-badge"><i className="ism-dot" />Snapshot {dayLabel(snap.builtAt.slice(0, 10))}</span>
              <span className="ism-badge">{int(t.lines)} lines</span>
            </span>
          </div>
          <div className="ism-navrow">
            <nav className="ism-tabs" aria-label="Sections">
              {TABS.map((x) => <button key={x.id} type="button" aria-current={tab === x.id ? "page" : undefined} onClick={() => setTab(x.id)}>{x.label}</button>)}
            </nav>
            <div className="ism-filterbar">
              {whole ? <span className="ism-dim">Click any bar or row to filter</span> : (
                <>
                  {(Object.keys(filter) as FilterKey[]).map((k) => (
                    <button key={k} type="button" className="ism-chip" onClick={() => setFilter((f) => omit(f, k))}><span>{FILTER_NAMES[k]}</span>{filter[k]} <X size={12} /></button>
                  ))}
                  <button type="button" className="ism-link" onClick={() => setFilter({})}>Clear</button>
                </>
              )}
            </div>
          </div>
        </header>

        <Kpis {...ctx} until={until} />

        <main className="ism-body">
          {tab === "overview" ? <Overview {...ctx} /> : null}
          {tab === "pnl" ? <Pnl {...ctx} /> : null}
          {tab === "categories" ? <Categories {...ctx} /> : null}
          {tab === "team" ? <Team {...ctx} /> : null}
          {tab === "customers" ? <Customers {...ctx} /> : null}
          {tab === "delivery" ? <Delivery {...ctx} /> : null}
        </main>

        <footer className="ism-foot">
          <span>Source: Sales Masterbase, {snap.month}. Cancelled, not confirmed and refunded orders are left out. NMV includes GST; margin is net of discounts and cost of goods.{snap.notFilled ? ` On ${int(snap.notFilled)} lines finance has not filled yet, NMV is the link price.` : ""}</span>
          <span>Snapshot {snap.builtAt.replace("T", " ")}</span>
        </footer>
      </div>
    </div>
  );
}

type Ctx = { snap: Snapshot; ls: Line[]; t: ReturnType<typeof totals>; whole: boolean; pick: (k: FilterKey, v: string) => void; filter: Filter; /** The same days of the month before, with the same filter. */ old: Line[] | null; oldName: string };

function omit(f: Filter, k: FilterKey): Filter {
  const next = { ...f };
  delete next[k];
  return next;
}

/* ---------- headline numbers ---------- */

/** "−40% on November", or nothing without a month before. */
function Change({ now, was, name }: { now: number; was: number | null | undefined; name: string }) {
  if (!was) return null;
  const d = Math.round((now / was - 1) * 100);
  return <em className={`ism-change${d < 0 ? " is-down" : d > 0 ? " is-up" : ""}`}>{d > 0 ? "+" : d < 0 ? "−" : ""}{Math.abs(d)}%{name ? ` on ${name}` : ""}</em>;
}

function Kpis({ t, ls, snap, old, oldName, until }: Ctx & { until: string }) {
  const tr = trends(ls, monthKey(snap), until);
  const o = useMemo(() => (old ? totals(old) : null), [old]);
  const items = [
    { label: "Net sales (NMV)", value: money(t.nmv), sub: `${money(t.nmvEx)} before GST`, now: t.nmv, was: o?.nmv, line: tr.nmv, hint: "7-day average per day", zero: true },
    { label: "GMV at list price", value: money(t.gmv), sub: `${pct(t.discPct, 1)} given as discount`, now: t.gmv, was: o?.gmv, line: tr.gmv, hint: "7-day average per day", zero: true },
    { label: "Orders", value: int(t.orders), sub: `${int(t.units)} units`, now: t.orders, was: o?.orders, line: tr.orders, hint: "7-day average per day", zero: true },
    { label: "Average order", value: money(t.aov), sub: "NMV per order", now: t.aov, was: o?.aov, line: tr.aov, hint: "over the last 7 days", zero: false },
    { label: "Net margin", value: t.nmPct == null ? "Not yet" : pct(t.nmPct, 1), sub: t.nmPct == null ? `cost known for ${int(t.lines - t.uncosted)} of ${int(t.lines)} lines` : `${money(t.nm)} after cost of goods`, now: 0, was: null, line: t.nmPct == null ? [] : tr.margin, hint: "over the last 7 days", zero: false },
    { label: "Customers", value: int(t.customers), sub: `${int(t.newCustomers)} new · ${int(t.repeatCustomers)} returning`, now: t.customers, was: o?.customers, line: tr.customers, hint: "customers so far", zero: true },
  ];
  return (
    <section className="ism-kpis" aria-label="Headline numbers">
      {items.map((k) => (
        <div key={k.label} className="ism-kpi">
          <span className="ism-label">{k.label}</span>
          <strong>{k.value}</strong>
          <small>{k.sub}</small>
          <Change now={k.now} was={k.was} name={oldName} />
          {k.line.length ? <Spark values={k.line} hint={`1 to ${dayLabel(until)}: ${k.hint}`} zero={k.zero} /> : null}
        </div>
      ))}
    </section>
  );
}

/** A thin trend line for a headline tile. Hover it for what it shows. */
function Spark({ values, hint, zero }: { values: number[]; hint: string; zero: boolean }) {
  const W = 160, H = 28;
  const hi = Math.max(...values);
  const lo = zero ? 0 : Math.min(...values) - (hi - Math.min(...values)) * 0.25;
  const y = (v: number) => H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 5);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, values.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <span className="ism-spark" title={hint}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <path d={`${d}L${W},${H}L0,${H}Z`} className="ism-spark-fill" />
        <path d={d} className="ism-spark-line" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}

/* ---------- building blocks ---------- */

function Panel({ title, sub, aside, span, children, className = "" }: { title: string; sub?: string; aside?: ReactNode; span: number; children: ReactNode; className?: string }) {
  return (
    <section className={`ism-panel ${className}`} style={{ gridColumn: `span ${span}` } as CSSProperties}>
      <div className="ism-panel-head"><h2>{title}{sub && aside ? <small>{sub}</small> : null}</h2>{aside ?? (sub ? <span>{sub}</span> : null)}</div>
      <div className="ism-panel-body">{children}</div>
    </section>
  );
}

const marginNote = (g: Group) => (g.nmPct == null ? ` · ${int(g.orders)} orders` : ` · margin ${pct(g.nmPct, 1)}`);

/** Ranked rows with a share bar. Click a row to filter everything by it. */
function Ranked({ rows, onPick, active, max = 8, note, fit = false }: { rows: Group[]; onPick?: (k: string) => void; active?: string; max?: number; note?: (g: Group) => string; fit?: boolean }) {
  const [box, shown] = useFit(Math.min(max, rows.length), rows.length, fit);
  const top = rows.slice(0, shown);
  const big = Math.max(1, ...top.map((r) => r.nmv));
  return (
    <div className={`ism-ranked${fit ? " is-fit" : ""}`} ref={box}>
      {top.map((r) => (
        <button key={r.key} type="button" className={`ism-row${active === r.key ? " is-on" : ""}`} onClick={onPick ? () => onPick(r.key) : undefined} disabled={!onPick}>
          <span className="ism-row-top"><span className="ism-row-name">{r.key}</span><b>{money(r.nmv)}</b></span>
          <span className="ism-row-bot">
            <span className="ism-track"><i style={{ width: `${(r.nmv / big) * 100}%` }} /></span>
            <small>{note ? note(r) : `${pct(r.share)} · ${int(r.orders)} orders`}</small>
          </span>
        </button>
      ))}
      {rows.length > shown ? <p className="ism-more">+ {rows.length - shown} more, together {money(rows.slice(shown).reduce((s, r) => s + r.nmv, 0))}</p> : null}
    </div>
  );
}

/** How many rows fit the card's height, so a list never spills over on a smaller screen. */
function useFit(max: number, total: number, on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(max);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const ro = new ResizeObserver(() => {
      const row = el.querySelector<HTMLElement>(".ism-row");
      if (!row) return;
      const rh = row.offsetHeight, h = el.clientHeight;
      const all = Math.min(max, total);
      setN(all * rh <= h && all === total ? all : Math.max(3, Math.min(all, Math.floor((h - 20) / rh))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [max, total, on]);
  return [ref, on ? n : max] as const;
}

function Split({ parts }: { parts: Array<{ label: string; value: number; tone: string; sub?: string }> }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="ism-split">
      <div className="ism-split-bar">{parts.filter((p) => p.value > 0).map((p) => <i key={p.label} style={{ flexGrow: p.value, background: p.tone }} title={`${p.label}: ${Math.round((p.value / total) * 100)}%`} />)}</div>
      <div className="ism-split-legend">
        {parts.map((p) => (
          <div key={p.label}><span><i style={{ background: p.tone }} />{p.label}</span><b>{pct(p.value / total)}</b>{p.sub ? <small>{p.sub}</small> : null}</div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="ism-stat"><span className="ism-label">{label}</span><strong>{value}</strong>{sub ? <small>{sub}</small> : null}</div>;
}

/* ---------- tabs ---------- */

function Overview({ snap, ls, t, pick, filter }: Ctx) {
  const [hover, setHover] = useState<number | null>(null);
  if (!t.lines) return <p className="ism-empty">Nothing matches this filter.</p>;
  const days = daily(ls, monthKey(snap));
  const bestI = days.reduce((a, d, i) => (d.nmv > days[a].nmv ? i : a), 0);
  const live = days.filter((d) => d.nmv > 0).length || 1;
  const h = hover == null ? null : days[hover];
  const sub = h
    ? h.nmv > 0
      ? `${weekday(h.day)} ${dayLabel(h.day)} · ${money(h.nmv)} · ${int(h.orders)} ${h.orders === 1 ? "order" : "orders"}${h.orders ? ` · ${money(h.nmv / h.orders)} each` : ""}`
      : `${weekday(h.day)} ${dayLabel(h.day)} · no sales`
    : `Best day ${dayLabel(days[bestI].day)}, ${money(days[bestI].nmv)} · daily average ${money(t.nmv / live)}`;
  return (
    <div className="ism-grid ism-grid-ov">
      <Panel title="Net sales per day" sub={sub} aside={<Legend />} span={12} className={`is-daily${h ? " is-hovering" : ""}`}>
        <DailyChart days={days} best={bestI} hover={hover} onHover={setHover} />
      </Panel>
      <Panel title="Category" sub="Share of net sales" span={4}><Ranked rows={groupBy(ls, (l) => l.cat)} onPick={(k) => pick("cat", k)} active={filter.cat} max={8} fit note={(g) => `${pct(g.share)}${marginNote(g)}`} /></Panel>
      <Panel title="How the sale came in" sub="Channel" span={4}><Ranked rows={groupBy(ls, (l) => l.channel)} onPick={(k) => pick("channel", k)} active={filter.channel} max={8} fit note={(g) => `${pct(g.share)} · ${money(g.aov)} each`} /></Panel>
      <Panel title="Hub" sub="Where the seller sits" span={4}><Ranked rows={groupBy(ls, (l) => l.hub)} onPick={(k) => pick("hub", k)} active={filter.hub} max={8} fit note={(g) => `${pct(g.share)} · ${int(g.orders)} orders`} /></Panel>
    </div>
  );
}

/** A round scale for the chart: four even steps, e.g. 32.2 L becomes 0, 10, 20, 30, 40 L. */
function niceStep(v: number): number {
  if (v <= 0) return 1;
  const raw = (v * 1.02) / 4, p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

function Legend() {
  return <div className="ism-legend" aria-hidden><span><i className="is-bar" />Net sales that day</span><span><i className="is-best" />Best day</span><span><i className="is-hover" />Hover a bar for the day</span></div>;
}

const tick = (v: number) => money(v, v % (v >= 1e7 ? 1e7 : v >= 1e5 ? 1e5 : 1e3) === 0 ? 0 : 1);

/** Net sales per day as bars. Hover a bar: it turns blue, its amount sits on top, the card header shows the day. */
function DailyChart({ days, best, hover, onHover }: { days: Array<{ day: string; nmv: number; orders: number }>; best: number; hover: number | null; onHover: (i: number | null) => void }) {
  const step = niceStep(Math.max(...days.map((d) => d.nmv)));
  const top = step * 4;
  const n = days.length;
  const cols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } as CSSProperties;
  const shown = hover ?? best;
  return (
    <div className="ism-daily">
      <div className="ism-axis" aria-hidden>{[4, 3, 2, 1, 0].map((k) => <span key={k} style={{ top: `${(1 - k / 4) * 100}%` }}>{k ? tick(step * k) : "0"}</span>)}</div>
      <div className="ism-plot" style={cols} onMouseLeave={() => onHover(null)}>
        {[4, 3, 2, 1].map((k) => <u key={k} style={{ top: `${(1 - k / 4) * 100}%` }} />)}
        {days.map((d, i) => {
          const hp = (d.nmv / top) * 100;
          const inside = hp > 84;
          return (
            <b key={d.day} className={`${i === best ? "is-best" : ""}${i === hover ? " is-on" : ""}${weekday(d.day) === "Sun" ? " is-sun" : ""}`} style={{ "--i": i } as CSSProperties} onMouseEnter={() => onHover(i)} aria-label={`${dayLabel(d.day)}: ${money(d.nmv)}`}>
              <i style={{ height: `${hp}%` }} />
              {i === shown && (d.nmv > 0 || i === hover) ? <em className={`${inside ? "is-inside" : ""}${i === hover ? " is-hover" : ""}`} style={{ bottom: inside ? `calc(${hp}% - 26px)` : `calc(${hp}% + 6px)` }}>{d.nmv > 0 ? money(d.nmv) : "No sales"}</em> : null}
            </b>
          );
        })}
      </div>
      <div className="ism-xaxis" style={cols} aria-hidden>
        {days.map((d, i) => <span key={d.day} className={`${weekday(d.day) === "Sun" ? "is-sun" : ""}${i === hover ? " is-on" : ""}`}>{Number(d.day.slice(8))}</span>)}
      </div>
    </div>
  );
}

/** The welcome screen: a second of "We are EPIK", then it lifts away. Click to skip. */
function Splash({ month }: { month: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <div className="ism-splash" role="presentation" onClick={() => setGone(true)} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setGone(true); }}>
      <div className="ism-splash-in">
        <EpikLogo height={26} className="ism-splash-logo text-[#00239b]" />
        <p className="ism-splash-kicker">Welcome to EPIK Sales Intelligence</p>
        <h1 className="ism-splash-we">We are <em>EPIK</em></h1>
        <span className="ism-splash-rule" />
        <p className="ism-splash-month">{month}</p>
      </div>
    </div>
  );
}

function Pnl({ t, whole, snap, old, oldName }: Ctx) {
  const steps = pnl(t, snap.finance, whole);
  const bars = waterfall(steps);
  const lo = Math.min(0, ...bars.map((b) => Math.min(b.from, b.to)));
  const hi = Math.max(...bars.map((b) => Math.max(b.from, b.to)));
  const x = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
  const f = snap.finance;
  const orders = Math.max(1, t.orders);
  const fin = (k: string) => f[k] ?? 0;
  const ebitda = steps[steps.length - 1], closed = hasPnl(f), short = snap.month.split(" ")[0], o = old ? totals(old) : null;
  return (
    <div className="ism-grid ism-grid-1">
      <Panel title={closed ? "From list price to EBITDA" : t.nmPct == null ? "From list price to net revenue" : "From list price to net margin"} sub={!closed ? `Finance has not closed ${short} yet` : whole ? `Sales lines from the orders; costs below net margin from finance's ${short} P&L` : "For this filter, down to net margin (costs are only known for the whole month)"} span={7}>
        <div className="ism-fall">
          {bars.map((b) => (
            <div key={b.label} className={`ism-fall-row is-${b.kind}${b.value < 0 && b.kind === "total" ? " is-neg" : ""}`}>
              <span className="ism-fall-label">{b.label}{b.note ? <small>{b.note}</small> : null}</span>
              <span className="ism-fall-track">
                {lo < 0 ? <em style={{ left: `${x(0)}%` }} /> : null}
                <i style={{ left: `${x(Math.min(b.from, b.to))}%`, width: `${Math.max(0.4, x(Math.max(b.from, b.to)) - x(Math.min(b.from, b.to)))}%` }} />
              </span>
              <b>{money(b.value)}</b>
              <small className="ism-fall-pct">{t.nmvEx ? pct(b.value / t.nmvEx, 1) : ""}</small>
            </div>
          ))}
        </div>
        {t.nmPct == null ? <p className="ism-small">Margin and EBITDA come later: the sheet has the cost of goods for {int(t.lines - t.uncosted)} of {int(t.lines)} lines{closed ? "" : ` and no ${short} P&L`}.</p> : null}
      </Panel>
      <Panel title="Per order" sub="Unit economics" span={5}>
        <div className="ism-stats">
          <Stat label="Net sales" value={rupees(t.nmv / orders)} sub="incl. GST" />
          <Stat label="Discount" value={rupees(t.disc / orders)} sub={`${pct(t.discPct, 1)} of list`} />
          {t.nmPct == null ? <Stat label="Units" value={(t.units / orders).toFixed(1)} sub="per order line" /> : <Stat label="Net margin" value={rupees(t.nm / orders)} sub={`${pct(t.nmPct, 1)} of net revenue`} />}
          {whole && closed ? <Stat label="CDE and hub cost" value={rupees((fin("Demo Partner Cost-Existing") + fin("Hub Cost") + fin("Outward Logistics")) / orders)} sub="partners, hubs, delivery" /> : null}
          {whole && closed ? <Stat label="Demos booked" value={int(fin("Demos Booked"))} sub={`${int(fin("Demos Completed"))} done · ${pct(fin("Demos Completed") / Math.max(1, fin("Demos Booked")))} show-up`} /> : null}
          {whole && closed ? <Stat label="Demo to order" value={pct(fin("Conversion rate/Unq Order"))} sub={`finance's ${snap.month.split(" ")[0]} rate`} /> : null}
        </div>
        {o ? <Against rows={[["GMV", t.gmv, o.gmv], ["Discounts", t.disc, o.disc], ["GST", t.gst, o.gst], ["Net revenue", t.nmvEx, o.nmvEx]]} now={short} was={oldName} /> : null}
        {whole && closed ? (
          <p className="ism-small">
            EBITDA {money(ebitda.value)} on these order lines. Finance closed {short} at {money(fin("EBIDTA"))} on {money(fin("SUM of NMV Value (Inc GST)"))} NMV; the gap is orders cancelled or not confirmed after the close.
          </p>
        ) : null}
      </Panel>
    </div>
  );
}

/** Two months side by side. */
function Against({ rows, now, was }: { rows: [string, number, number][]; now: string; was: string }) {
  return <table className="ism-table ism-against"><thead><tr><th>Same days</th><th>{now}</th><th>{was}</th><th>Change</th></tr></thead><tbody>{rows.map(([name, a, b]) => <tr key={name}><td>{name}</td><td>{money(a)}</td><td>{money(b)}</td><td>{b ? <Change now={a} was={b} name="" /> : "new"}</td></tr>)}</tbody></table>;
}

function Categories({ ls, pick, filter }: Ctx) {
  const cats = groupBy(ls, (l) => l.cat);
  const products = groupBy(ls, (l) => l.product);
  return (
    <div className="ism-grid ism-grid-1">
      <Panel title="Every category" sub="Click a row to filter" span={6}>
        <div className="ism-table-wrap">
          <table className="ism-table">
            <thead><tr><th>Category</th><th>NMV</th><th>Share</th><th>Orders</th><th>Avg order</th><th>Discount</th><th>Margin</th></tr></thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.key} className={filter.cat === c.key ? "is-on" : ""} onClick={() => pick("cat", c.key)}>
                  <td>{c.key}</td><td>{money(c.nmv)}</td><td><span className="ism-mini"><i style={{ width: `${c.share * 100}%` }} /></span>{pct(c.share)}</td>
                  <td>{int(c.orders)}</td><td>{money(c.aov)}</td><td>{pct(c.discPct, 1)}</td><td className={c.nmPct != null && c.nmPct < 0 ? "is-neg" : ""}>{pct(c.nmPct, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Brands" sub="Top by net sales" span={3}><Ranked rows={groupBy(ls, (l) => l.brand)} onPick={(k) => pick("brand", k)} active={filter.brand} max={8} note={(g) => `${pct(g.share)}${marginNote(g)}`} /></Panel>
      <Panel title="Best-selling products" sub="By net sales" span={3}>
        <ol className="ism-products">
          {products.slice(0, 8).map((p) => <li key={p.key}><span title={p.key}>{p.key}</span><b>{money(p.nmv)}</b><small>{int(p.units)} units · {money(p.nmv / Math.max(1, p.units))} each</small></li>)}
        </ol>
      </Panel>
    </div>
  );
}

function Team({ ls, snap, pick, filter, old, oldName }: Ctx) {
  const byPoc = new Map(groupBy(ls, (l) => l.poc).map((g) => [g.key, g]));
  const rows = snap.cdeTargets.filter((c) => c.target > 0).map((c) => ({ ...c, nmv: byPoc.get(c.name)?.nmv ?? 0, orders: byPoc.get(c.name)?.orders ?? 0 })).sort((a, b) => b.nmv / b.target - a.nmv / a.target);
  const sellers = groupBy(ls, (l) => l.poc).filter((g) => g.key !== "Website");
  const hit = rows.filter((r) => r.nmv >= r.target).length, short = snap.month.split(" ")[0];
  const then = new Map(groupBy(old ?? [], (l) => l.poc).map((g) => [g.key, g.nmv]));
  const both = [...new Set([...byPoc.keys(), ...then.keys()])].filter((k) => k !== "Website" && k !== "Not set").map((name) => ({ name, now: byPoc.get(name)?.nmv ?? 0, was: then.get(name) ?? 0 })).sort((a, b) => b.now - a.now || b.was - a.was);
  const top = Math.max(1, ...both.map((r) => Math.max(r.now, r.was)));
  return (
    <div className="ism-grid ism-grid-1">
      {!rows.length ? (
        <Panel title={old ? `${short} against ${oldName}` : "Sellers"} sub={`The sheet has no ${short} targets yet${old ? ` · the line marks ${oldName}, same days` : ""}`} span={7}>
          <div className="ism-targets">
            {both.map((r) => (
              <button key={r.name} type="button" className={`ism-target${filter.poc === r.name ? " is-on" : ""}`} onClick={() => pick("poc", r.name)}>
                <span className="ism-target-name">{r.name}</span>
                <span className="ism-target-track"><i style={{ width: `${(r.now / top) * 100}%` }} className={r.now >= r.was ? "is-hit" : ""} />{r.was ? <em style={{ left: `${(r.was / top) * 100}%` }} /> : null}</span>
                <b>{r.was ? `${r.now >= r.was ? "+" : "−"}${Math.abs(Math.round((r.now / r.was - 1) * 100))}%` : "new"}</b>
                <small>{money(r.now)}{old ? `, was ${money(r.was)}` : ""}</small>
              </button>
            ))}
          </div>
        </Panel>
      ) : <Panel title="CDEs against target" sub={`${hit} of ${rows.length} beat their ${short} target · the line marks 100%`} span={7}>
        <div className="ism-targets">
          {rows.map((r) => {
            const a = r.nmv / r.target;
            return (
              <button key={r.name} type="button" className={`ism-target${filter.poc === r.name ? " is-on" : ""}`} onClick={() => pick("poc", r.name)}>
                <span className="ism-target-name">{r.name}<small>{r.hub}</small></span>
                <span className="ism-target-track"><i style={{ width: `${Math.min(1, a / 2) * 100}%` }} className={a >= 1 ? "is-hit" : ""} /><em /></span>
                <b>{pct(a)}</b>
                <small>{money(r.nmv)} of {money(r.target)}</small>
              </button>
            );
          })}
        </div>
      </Panel>}
      <Panel title="Top sellers" sub="Net sales, website orders left out" span={5}><Ranked rows={sellers} onPick={(k) => pick("poc", k)} active={filter.poc} max={9} note={(g) => `${int(g.orders)} orders · ${money(g.aov)} each${g.nmPct == null ? "" : marginNote(g)}`} /></Panel>
    </div>
  );
}

function Customers({ ls, t, whole, snap, pick, filter }: Ctx) {
  const ch = groupBy(ls, (l) => l.channel);
  const follow = ls.filter((l) => l.followUp).reduce((s, l) => s + l.nmv, 0);
  const f = snap.finance;
  return (
    <div className="ism-grid ism-grid-1">
      <Panel title="Who bought" span={4}>
        <Split parts={[
          { label: "New customers", value: t.newCustomers, tone: "#0a0a0a", sub: `${int(t.newCustomers)} people` },
          { label: "Returning", value: t.repeatCustomers, tone: "#00239b", sub: `${int(t.repeatCustomers)} people` },
        ]} />
        <div className="ism-stats is-two">
          <Stat label="Spend per customer" value={money(t.nmv / Math.max(1, t.customers))} sub="NMV incl. GST" />
          <Stat label="Closed after a follow-up" value={pct(t.nmv ? follow / t.nmv : null)} sub="of net sales" />
          {whole && closed ? <Stat label="Demos booked" value={int(f["Demos Booked"] ?? 0)} sub={`${int(f["Demos Completed"] ?? 0)} completed`} /> : null}
          {whole && closed ? <Stat label="Demo to order" value={pct(f["Conversion rate/Unq Order"])} sub={`finance's ${snap.month.split(" ")[0]} rate`} /> : null}
        </div>
      </Panel>
      <Panel title="Channels" sub="Click a row to filter" span={8}>
        <div className="ism-table-wrap">
          <table className="ism-table">
            <thead><tr><th>Channel</th><th>NMV</th><th>Share</th><th>Orders</th><th>Avg order</th><th>Discount</th><th>Margin</th><th>Returning</th></tr></thead>
            <tbody>
              {ch.map((c) => (
                <tr key={c.key} className={filter.channel === c.key ? "is-on" : ""} onClick={() => pick("channel", c.key)}>
                  <td>{c.key}</td><td>{money(c.nmv)}</td><td><span className="ism-mini"><i style={{ width: `${c.share * 100}%` }} /></span>{pct(c.share)}</td>
                  <td>{int(c.orders)}</td><td>{money(c.aov)}</td><td>{pct(c.discPct, 1)}</td><td>{pct(c.nmPct, 1)}</td><td>{pct(c.customers ? c.repeatCustomers / c.customers : null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="ism-small">Partner stores are sales through other shops (ABC, Curioso, Jain Electronics, Makeup Biography and others).</p>
      </Panel>
    </div>
  );
}

const STATUS_TONE: Record<string, string> = { Delivered: "#0a0a0a", "On the way": "#00239b", "At hub": "#8f9fd1", Confirmed: "#dcdcdc" };

function Delivery({ ls, t }: Ctx) {
  const st = groupBy(ls, (l) => l.status);
  const order = ["Delivered", "On the way", "At hub", "Confirmed"];
  const tats = ls.filter((l) => l.tat != null && l.tat >= 0).map((l) => l.tat as number);
  const buckets = [
    { label: "Same or next day", test: (d: number) => d <= 1 },
    { label: "2 to 3 days", test: (d: number) => d >= 2 && d <= 3 },
    { label: "4 to 7 days", test: (d: number) => d >= 4 && d <= 7 },
    { label: "8 to 14 days", test: (d: number) => d >= 8 && d <= 14 },
    { label: "15 days or more", test: (d: number) => d >= 15 },
  ].map((b) => ({ ...b, n: tats.filter(b.test).length }));
  const bMax = Math.max(1, ...buckets.map((b) => b.n));
  const sorted = [...tats].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const due = groupBy(ls.filter((l) => l.due > 0), (l) => l.status);
  return (
    <div className="ism-grid ism-grid-1">
      <Panel title="Where the orders are" sub="Order lines by status today" span={4}>
        <Split parts={order.map((k) => { const g = st.find((x) => x.key === k); return { label: k, value: g?.lines ?? 0, tone: STATUS_TONE[k], sub: g ? `${int(g.lines)} lines · ${money(g.nmv)}` : "none" }; })} />
      </Panel>
      <Panel title="Days from sale to delivery" sub={`${int(tats.length)} delivered lines · median ${median ?? "—"} days`} span={4}>
        <div className="ism-hist">
          {buckets.map((b) => (
            <div key={b.label}><span>{b.label}</span><span className="ism-track"><i style={{ width: `${(b.n / bMax) * 100}%` }} /></span><b>{pct(tats.length ? b.n / tats.length : null)}</b></div>
          ))}
        </div>
      </Panel>
      <Panel title="Cash" sub="Collected against order value" span={4}>
        <div className="ism-stats is-two">
          <Stat label="Collected" value={money(t.paid)} sub={pct(t.collectedPct)} />
          <Stat label="Still to collect" value={money(t.due)} sub={`${int(ls.filter((l) => l.due > 0).length)} order lines`} />
        </div>
        <div className="ism-hist is-tight">
          {due.map((g) => <div key={g.key}><span>{g.key}</span><span className="ism-track"><i style={{ width: `${(g.due / Math.max(1, t.due)) * 100}%` }} /></span><b>{money(g.due)}</b></div>)}
        </div>
      </Panel>
    </div>
  );
}
