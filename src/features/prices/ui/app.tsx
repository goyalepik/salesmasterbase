"use client";

import { ArrowUpRight, Check, Download, Search, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { savePriceMatch } from "@/app/actions/prices";
import { EpikLogo } from "@/features/brand/epik-logo";
import { Block, Lines, Rank, SidePanel, type Bit } from "@/features/market/side-panel";
import { STORES, applyChoices, bestDeals, brief, count, findings, groups, percent, rowsFor, rupees, sheet, sideOf, signed, storeGroups, thin, toFix, type Against, type Choices, type Count, type Filters, type Group, type Review, type Row, type Snapshot, type Store } from "../domain";

// Same look as Market Intel (its market.css is loaded on this page too). Blue = EPIK cheaper, orange = EPIK costs more.

const AGAINST: { id: Against; label: string }[] = [{ id: "Lowest", label: "Lowest price" }, ...STORES.map((s) => ({ id: s, label: s }))];
/** The skyline stops at 40% so one extreme price does not flatten the rest; the number shown is always the real one. */
const TOP = 0.4;
const FIRST = 40;
const BARS = 260;
const dayName = (day: string, year?: "numeric") => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year, timeZone: "Asia/Kolkata" }).format(new Date(`${day}T12:00:00+05:30`));
/** Saves a yes or no; the page changes once it is stored. */
type Say = (id: string, store: Store, url: string, same: boolean | null) => void;

const Card = ({ title, sub, end, className = "", children }: { title: string; sub?: string; end?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`mi-card ${className}`}><div className="mi-card-head"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{end}</div><div className="mi-card-body">{children}</div></section>
);
const Photo = ({ row, big }: { row: { image?: string }; big?: boolean }) => (
  // eslint-disable-next-line @next/next/no-img-element -- photos live on EPIK's own image server
  <span className={`pd-photo${big ? " is-big" : ""}`}>{row.image ? <img src={row.image} alt="" loading="lazy" /> : null}</span>
);
const Gap = ({ row }: { row: Row }) => <b className={`pd-gap is-${row.side}`}>{signed(row.gap)}</b>;

/** One thin bar per product, from the most cheaper to the most costly. Tapping anywhere picks the nearest bar. */
function Skyline({ rows, onOpen }: { rows: Row[]; onOpen: (r: Row) => void }) {
  const [at, setAt] = useState<number | null>(null), box = useRef<HTMLDivElement>(null);
  if (!rows.length) return <p className="mi-empty is-big">No product matches these filters.</p>;
  const near = (x: number) => { const b = box.current!.getBoundingClientRect(); return Math.min(rows.length - 1, Math.max(0, Math.floor(((x - b.left) / b.width) * rows.length))); };
  const bars = thin(rows, BARS), on = at === null ? -1 : Math.min(bars.length - 1, Math.floor((at / rows.length) * bars.length));
  const now = at === null ? null : rows[Math.min(at, rows.length - 1)], left = at === null ? 0 : ((at + 0.5) / rows.length) * 100;
  const key = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step) { e.preventDefault(); setAt((i) => Math.min(rows.length - 1, Math.max(0, (i ?? -1) + step))); }
    if (e.key === "Enter" && now) onOpen(now);
  };
  return (
    <div className="pd-sky">
      <div className="pd-sky-y" aria-hidden><span>+40%</span><span>Same</span><span>−40%</span></div>
      <div ref={box} className="pd-sky-box" role="slider" tabIndex={0} aria-label="Products from cheapest to costliest against other shops. Use the arrow keys, then Enter to open." aria-valuemin={1} aria-valuemax={rows.length} aria-valuenow={(at ?? 0) + 1} aria-valuetext={now ? `${now.name} ${now.size}, ${signed(now.gap)}` : undefined}
        onMouseMove={(e) => setAt(near(e.clientX))} onMouseLeave={() => setAt(null)} onBlur={() => setAt(null)} onClick={(e) => onOpen(rows[near(e.clientX)])} onKeyDown={key}>
        {bars.map((r, i) => <i key={r.id} className={`is-${r.side}${i === on ? " is-on" : ""}`}><i style={{ height: `${Math.max(0.8, (Math.min(TOP, Math.abs(r.gap)) / TOP) * 50)}%` }} /></i>)}
        {now ? <div className="mi-map-tip pd-tip" style={{ left: `${Math.min(86, Math.max(14, left))}%`, top: now.side === "higher" ? "54%" : "4%" }}><b>{now.name}</b><span>{now.size}</span><span>EPIK {rupees(now.price)} · {now.rival.store} {rupees(now.rival.price)}</span><strong>{signed(now.gap)}</strong></div> : null}
      </div>
    </div>
  );
}

const Split = ({ c }: { c: Count }) => (
  <span className="pd-split" title={`Cheaper ${c.lower}, same ${c.same}, costs more ${c.higher}`}>{(["lower", "same", "higher"] as const).map((k) => (c[k] ? <i key={k} className={`is-${k}`} style={{ flexGrow: c[k] }} /> : null))}</span>
);

function Stores({ list, against, pick }: { list: Group[]; against: Against; pick: (a: Against) => void }) {
  return <ul className="pd-stores">{list.map((g) => <li key={g.name}><button aria-pressed={against === g.name} onClick={() => pick(against === g.name ? "Lowest" : (g.name as Against))}><span><b>{g.name}</b><small>{g.total} products</small></span><Split c={g} /><span className="pd-stores-n"><small>{g.lower} cheaper</small><small>{g.higher} cost more</small></span></button></li>)}</ul>;
}

/** Typical difference per brand or category, either side of a middle line. */
function Sides({ list, pick, on }: { list: Group[]; pick: (name: string) => void; on: string }) {
  const max = Math.max(0.05, ...list.map((g) => Math.abs(g.gap!)));
  if (!list.length) return <p className="mi-empty">Not enough products here.</p>;
  return <ul className="pd-sides">{list.map((g) => { const higher = g.gap! > 0; return <li key={g.name}><button aria-pressed={on === g.name} onClick={() => pick(on === g.name ? "" : g.name)} title={`${g.name}: ${g.total} products, typical difference ${signed(g.gap!)}`}><span className="pd-sides-l">{g.name}</span><span className="pd-sides-t"><i className={`is-${sideOf(g.gap!)}`} style={{ width: `${(Math.abs(g.gap!) / max) * 50}%`, [higher ? "left" : "right"]: "50%" }} /></span><b>{signed(g.gap!)}</b></button></li>; })}</ul>;
}

function List({ rows, open, empty }: { rows: Row[]; open: (r: Row) => void; empty: string }) {
  if (!rows.length) return <p className="mi-empty">{empty}</p>;
  return <ul className="pd-list">{rows.slice(0, 10).map((r) => <li key={r.id}><button onClick={() => open(r)}><Photo row={r} /><span className="mi-prod"><span>{r.name}</span><small>{[r.size, `${rupees(r.price)} vs ${rupees(r.rival.price)}`].filter(Boolean).join(" · ")}</small></span><Gap row={r} /></button></li>)}</ul>;
}

type View = { title: string; rows: Row[]; brand?: string } | { row: Row } | { check: true };
/** A group of products broken down: how far apart, against whom, and which ones. */
function SlicePanel({ view, vs, only, open, close, back }: { view: Extract<View, { rows: Row[] }>; vs: string; only: (brand: string) => void; open: (v: View) => void; close: () => void; back?: () => void }) {
  const { title, rows, brand } = view, c = count(rows), [more, setMore] = useState(false);
  const list = c.higher ? [...rows].sort((a, b) => b.gap - a.gap) : rows;
  const bits = (of: (r: Row) => string): Bit[] => {
    const map = new Map<string, Row[]>();
    for (const r of rows) map.set(of(r), [...(map.get(of(r)) ?? []), r]);
    return [...map].map(([name, x]) => { const n = count(x); return { name, n: n.total, note: `${n.total} · ${signed(n.gap!)}`, split: [{ n: n.lower, tone: "var(--lower)" }, { n: n.same, tone: "var(--level)" }, { n: n.higher, tone: "var(--higher)" }] }; }).sort((a, b) => b.n - a.n);
  };
  const block = (label: string, of: (r: Row) => string) => { const b = bits(of); return b.length > 1 ? <Block title={label}><Rank bits={b} first={5} pick={(name) => open({ title: `${name} · ${title}`, rows: rows.filter((r) => of(r) === name) })} /></Block> : null; };
  return (
    <SidePanel title={title} sub={`Against ${vs}`} close={close} back={back} id={title}>
      {c.gap === null ? <p className="mi-empty">No products here.</p> : <>
        <div><span className={`sp-big pd-big is-${sideOf(c.gap)}`}>{signed(c.gap)}</span><p className="sp-say">Typical difference across {c.total === 1 ? "1 product" : `${c.total} products`}: {c.lower} cheaper, {c.same} the same, {c.higher} cost more.</p></div>
        <Split c={c} />
        <Lines lines={findings(rows)} />
        {brand ? <button className="mi-link" style={{ alignSelf: "flex-start" }} onClick={() => only(brand)}>Show only {brand} on the page</button> : null}
        {block("Cheapest other shop", (r) => r.rival.store)}{block("Brands", (r) => r.brand)}{block("Categories", (r) => r.category)}
        <Block title={c.higher ? "Products, costliest first" : "Products, cheapest first"}>
          <ul className="pd-list">{list.slice(0, more ? undefined : 12).map((r) => <li key={r.id}><button onClick={() => open({ row: r })}><Photo row={r} /><span className="mi-prod"><span>{r.name}</span><small>{[r.size, `${rupees(r.price)} vs ${rupees(r.rival.price)} at ${r.rival.store}`].filter(Boolean).join(" · ")}</small></span><Gap row={r} /></button></li>)}</ul>
          {rows.length > 12 ? <button className="mi-link sp-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${rows.length}`}</button> : null}
        </Block>
      </>}
    </SidePanel>
  );
}

/** One look-alike at a time: ours above, theirs below, yes or no. */
function CheckPanel({ list, say, busy, problem, close, back }: { list: Review[]; say: Say; busy: boolean; problem: string; close: () => void; back?: () => void }) {
  const [skipped, setSkipped] = useState<string[]>([]), id = (r: Review) => `${r.id}|${r.store}`, left = list.filter((r) => !skipped.includes(id(r))), r = left[0];
  if (!r) return <SidePanel title="Is it the same product?" close={close} back={back} id="none"><p className="mi-empty is-big">{skipped.length ? "Only the ones you skipped are left." : "All checked."}</p>{skipped.length ? <button className="mi-link" onClick={() => setSkipped([])}>Go through them again</button> : null}</SidePanel>;
  const gap = r.price / r.theirPrice - 1;
  return (
    <SidePanel title="Is it the same product?" sub={`${left.length} to check, most opened first`} close={close} back={back} id={id(r)}>
      <div className="pd-pair">
        <a href={r.url} target="_blank" rel="noreferrer"><small>EPIK</small><Photo row={r} big /><span><b>{r.name}</b>{r.size ? <small>{r.size}</small> : null}</span><strong>{rupees(r.price)}</strong><em>Open page<ArrowUpRight size={12} /></em></a>
        <a href={r.theirUrl} target="_blank" rel="noreferrer"><small>{r.store}</small><span><b>{r.theirs}</b></span><strong>{rupees(r.theirPrice)}</strong><em>Open page<ArrowUpRight size={12} /></em></a>
      </div>
      <p className="sp-do">{r.why}. If it is the same, EPIK {sideOf(gap) === "same" ? "has the same price" : `${gap > 0 ? "costs" : "is"} ${percent(gap)} ${gap > 0 ? "more" : "cheaper"}`}.</p>
      {problem ? <p className="pd-problem" role="alert">{problem}</p> : null}
      <div className="pd-answer"><button className="is-yes" disabled={busy} onClick={() => say(r.id, r.store, r.theirUrl, true)}><Check size={15} />Yes</button><button disabled={busy} onClick={() => say(r.id, r.store, r.theirUrl, false)}><X size={15} />No</button><button disabled={busy} className="is-skip" onClick={() => setSkipped((s) => [...s, id(r)])}>Skip</button></div>
    </SidePanel>
  );
}

function Panel({ row, readOn, say, busy, problem, close, back }: { row: Row; readOn: string; say: Say; busy: boolean; problem: string; close: () => void; back?: () => void }) {
  const [wrong, setWrong] = useState(false);
  const shops = [{ store: "EPIK", price: row.price, url: row.url, via: undefined as string | undefined, on: undefined as string | undefined }, ...row.offers].sort((a, b) => a.price - b.price), max = Math.max(...shops.map((s) => s.price));
  return (
    <SidePanel title={row.name} sub={[row.size, row.category].filter(Boolean).join(" · ")} close={close} back={back} id={row.id}>
          <div className="pd-panel-top"><Photo row={row} big /><div><span className={`pd-big is-${row.side}`}>{signed(row.gap)}</span><p>{brief(row)}</p></div></div>
          <ul className="pd-shops">{shops.map((s) => <li key={s.store} className={s.store === "EPIK" ? "is-epik" : ""}><a href={s.url} target="_blank" rel="noreferrer"><span>{s.store}<ArrowUpRight size={12} />{s.via || (s.on && s.on !== readOn) ? <small>{[s.via ? `via ${s.via}` : "", s.on && s.on !== readOn ? `read ${dayName(s.on)}` : ""].filter(Boolean).join(", ")}</small> : null}</span><b>{rupees(s.price)}</b><i style={{ width: `${(s.price / max) * 100}%` }} /></a></li>)}</ul>
          <dl className="mi-nums">{row.mrp ? <div><dt>MRP on EPIK</dt><dd>{rupees(row.mrp)}</dd></div> : null}<div><dt>Opened on EPIK, last 30 days</dt><dd>{row.viewers.toLocaleString("en-IN")} people</dd></div><div><dt>Prices read</dt><dd>{dayName(readOn, "numeric")}</dd></div></dl>
          {wrong ? <Block title="Which one is not the same product?"><div className="pd-wrong">{row.offers.map((o) => <button key={o.store} disabled={busy} onClick={() => say(row.id, o.store, o.url, false)}>{o.store}, {rupees(o.price)}</button>)}</div></Block> : <button className="mi-link" style={{ alignSelf: "flex-start" }} onClick={() => setWrong(true)}>A price is for another product</button>}
          {problem ? <p className="pd-problem" role="alert">{problem}</p> : null}
    </SidePanel>
  );
}

const SORTS = [["viewers", "Most opened"], ["higher", "Costs more"], ["lower", "Cheaper"]] as const;

function All({ rows, open }: { rows: Row[]; open: (r: Row) => void }) {
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("viewers"), [more, setMore] = useState(false);
  const list = useMemo(() => (sort === "lower" ? rows : sort === "higher" ? [...rows].reverse() : [...rows].sort((a, b) => b.viewers - a.viewers)), [rows, sort]);
  return (
    <Card title="All products" sub={`${rows.length} compared`} className="mi-table-card pd-all" end={<div className="mi-seg" role="radiogroup" aria-label="Sort">{SORTS.map(([id, label]) => <button key={id} role="radio" aria-checked={sort === id} onClick={() => setSort(id)}>{label}</button>)}</div>}>
      <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Product</th><th>EPIK</th>{STORES.map((s) => <th key={s}>{s}</th>)}<th>Difference</th></tr></thead>
        <tbody>{list.slice(0, more ? undefined : FIRST).map((r) => <tr key={r.id} onClick={() => open(r)}><td><button className="mi-td-name" title={r.name}><span>{r.name}</span><small>{r.size}</small></button></td><td><b>{rupees(r.price)}</b></td>{STORES.map((s) => { const o = r.offers.find((x) => x.store === s); return <td key={s}>{o ? rupees(o.price) : <span className="pd-none">–</span>}</td>; })}<td><Gap row={r} /></td></tr>)}</tbody></table></div>
      {rows.length > FIRST ? <button className="mi-link pd-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${rows.length}`}</button> : null}
    </Card>
  );
}

export function PricesApp({ snapshot: read, saved }: { snapshot: Snapshot; saved: Choices }) {
  const [choices, setChoices] = useState(saved), [problem, setProblem] = useState(""), [busy, start] = useTransition();
  const snapshot = useMemo(() => applyChoices(read, choices), [read, choices]), review = snapshot.review ?? [];
  const [f, setF] = useState<Filters>({ against: "Lowest", category: "", brand: "", words: "" }), [views, setViews] = useState<View[]>([]), [close] = useState(() => () => setViews([]));
  const open = (v: View) => setViews((old) => [...old, v]), setOpen = (row: Row) => open({ row }), back = views.length > 1 ? () => setViews((old) => old.slice(0, -1)) : undefined, view = views.at(-1);
  const say: Say = (id, store, url, same) => start(async () => {
    const r = await savePriceMatch(id, store, url, same).catch(() => ({ choices: null, problem: "Could not save that. Try again." }));
    setProblem(r.problem ?? "");
    if (!r.choices) return;
    setChoices(r.choices);
    // The product on show has changed: take it off the panel stack.
    if (view && "row" in view) setViews((old) => old.slice(0, -1));
  });
  const set = (part: Partial<Filters>) => setF((old) => ({ ...old, ...part }));
  const { products } = snapshot, day = dayName(snapshot.readOn, "numeric");
  const categories = useMemo(() => { const n = new Map<string, number>(); for (const p of products) n.set(p.category, (n.get(p.category) ?? 0) + 1); return [...n].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || b[1] - a[1]); }, [products]);
  const rows = useMemo(() => rowsFor(products, f), [products, f]), c = count(rows), vs = f.against === "Lowest" ? "the lowest other price" : f.against;
  const save = () => { const url = URL.createObjectURL(new Blob([sheet(rows)], { type: "text/csv;charset=utf-8" })), a = document.createElement("a"); a.href = url; a.download = `epik-prices-${snapshot.readOn}.csv`; a.click(); URL.revokeObjectURL(url); };
  // Each chart ignores its own filter, so the choice that is on can be changed from the same place.
  const brands = useMemo(() => groups(rowsFor(products, { ...f, brand: "" }), "brand"), [products, f]);
  const stores = useMemo(() => storeGroups(products, f), [products, f]);
  const share = (n: number) => (c.total ? `${Math.round((n / c.total) * 100)}% of products` : "–");
  return (
    <div className="mi pd">
      <header className="mi-nav">
        <Link href="/" className="mi-brand" aria-label="EPIK home"><EpikLogo height={15} className="text-[#00239b]" /><span>Price Difference Analysis</span></Link>
        <nav className="mi-tabs" aria-label="Category">{[["", "All"] as const, ...categories.map(([n]) => [n, n] as const)].map(([id, label]) => <button key={label} aria-current={f.category === id ? "page" : undefined} onClick={() => set({ category: id, brand: "" })}>{label}</button>)}</nav>
        <div className="mi-nav-end">{review.length ? <button className="pd-check" onClick={() => open({ check: true })}>Check matches<b>{review.length}</b></button> : null}<span className="mi-edition">Prices of {day}</span></div>
      </header>
      <main className="mi-main">
        <div className="mi-page">
          <header className="mi-head">
            <div className="mi-head-text"><h1>Price Difference Analysis</h1><p>getepik.in against {vs}, same product and size.</p></div>
            <div className="mi-head-tools">
              <div className="mi-seg" role="radiogroup" aria-label="Compare with">{AGAINST.map((a) => <button key={a.id} role="radio" aria-checked={f.against === a.id} onClick={() => set({ against: a.id })}>{a.label}</button>)}</div>
              <label className="mi-search"><Search size={14} /><input value={f.words} onChange={(e) => set({ words: e.target.value })} placeholder="Find a product" aria-label="Find a product" /></label>
              <button className="pd-save" onClick={save}><Download size={13} />Excel file</button>
            </div>
          </header>
          <div className="mi-grid pd-grid">
            <div className="mi-kpis">
              <button className="sp-tile" onClick={() => open({ title: "Every product compared", rows })}><span>Compared</span><b>{c.total.toLocaleString("en-IN")}</b><small>{snapshot.catalogue ? `of ${snapshot.catalogue.toLocaleString("en-IN")} on the site` : "products"}</small></button>
              <button className="sp-tile" onClick={() => open({ title: "EPIK is cheaper", rows: rows.filter((r) => r.side === "lower") })}><span><i className="pd-dot is-lower" />EPIK is cheaper</span><b>{c.lower}</b><small>{share(c.lower)}</small></button>
              <button className="sp-tile" onClick={() => open({ title: "EPIK costs more", rows: rows.filter((r) => r.side === "higher") })}><span><i className="pd-dot is-higher" />EPIK costs more</span><b>{c.higher}</b><small>{share(c.higher)}</small></button>
              <button className="sp-tile" onClick={() => open({ title: "Typical difference", rows })}><span>Typical difference</span><b>{c.gap === null ? "–" : signed(c.gap)}</b><small>{c.gap === null || Math.abs(c.gap) <= 0.01 ? "middle product" : `half are ${c.gap < 0 ? "cheaper" : "costlier"} still`}</small></button>
            </div>
            <Card title={rows.length > BARS ? "Every product, cheapest to costliest" : "Every product, one bar each"} sub={`Down is cheaper than ${vs}, up costs more. Bars stop at 40%. Tap one.`} className="pd-hero" end={f.brand ? <button className="mi-link" onClick={() => set({ brand: "" })}>{f.brand} only ×</button> : null}><Skyline rows={rows} onOpen={setOpen} /></Card>
            <Card title="Shop by shop" sub="Tap to compare the page with one."><Stores list={stores} against={f.against} pick={(against) => set({ against })} /></Card>
            <Card title="Costs more, opened most" sub="Worth a look first."><List rows={toFix(rows)} open={setOpen} empty="Nothing costs more here." /></Card>
            <Card title="Cheaper, opened most" sub="Worth showing in ads."><List rows={bestDeals(rows)} open={setOpen} empty="Nothing is cheaper here." /></Card>
            <Card title="By brand" sub="Typical difference. Tap one to open it."><Sides list={brands} on={f.brand} pick={(brand) => (brand ? open({ title: brand, brand, rows: rowsFor(products, { ...f, brand }) }) : set({ brand }))} /></Card>
            <All rows={rows} open={setOpen} />
          </div>
          <p className="mi-note">Shelf prices read on {day} (some a day or two earlier, shown on the product), before bank offers, coupons and exchange. Within 1% counts as the same. A product is matched by model number, or by name and size. Amazon prices, and some Flipkart ones, come through Smartprix. Croma and Reliance Digital do not let their prices be read, so they are not here.</p>
        </div>
      </main>
      {!view ? null : "check" in view ? <CheckPanel list={review} say={say} busy={busy} problem={problem} close={close} back={back} /> : "row" in view ? <Panel row={view.row} readOn={snapshot.readOn} say={say} busy={busy} problem={problem} close={close} back={back} /> : <SlicePanel key={`${views.length}:${view.title}`} view={view} vs={vs} only={(brand) => { set({ brand }); close(); }} open={open} close={close} back={back} />}
    </div>
  );
}
