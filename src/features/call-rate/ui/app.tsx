"use client";

import { ArrowRight, Download, Phone, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EpikLogo } from "@/features/brand/epik-logo";
import { NO_EXPERT, NOT_ASSIGNED, TEAM_STORES, byDay, byHour, callBacks, count, csv, experts, groups, int, lasted, percent, phoneOf, reasons, toRebook, when, type Booking, type Call, type Group, type Person, type Request, type Slot } from "../domain";

// Same look as Market Intel (its market.css is loaded on this page too). Blue = answered, orange = missed.

type Data = { readAt: string; requests: Request[]; answered: Call[]; bookings: Booking[]; team: { phone: string; stores: number; taps: number }[] };
type Tab = "overview" | "people" | "products" | "stores" | "bookings";
const TABS: [Tab, string][] = [["overview", "Overview"], ["people", "Call back"], ["products", "Products"], ["stores", "Stores and experts"], ["bookings", "Booked calls"]];
const PERIODS = [[0, "All"], [30, "30 days"], [7, "7 days"], [1, "24 hours"]] as const;
const FIRST = 60, DAY = 86_400_000;

const Card = ({ title, sub, end, className = "", children }: { title: string; sub?: string; end?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`mi-card ${className}`}><div className="mi-card-head"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{end}</div><div className="mi-card-body">{children}</div></section>
);
const Save = ({ name, head, rows }: { name: string; head: string[]; rows: () => (string | number)[][] }) => (
  <button className="cr-save" onClick={() => { const url = URL.createObjectURL(new Blob([csv(head, rows())], { type: "text/csv;charset=utf-8" })), a = document.createElement("a"); a.href = url; a.download = `${name}.csv`; a.click(); URL.revokeObjectURL(url); }}><Download size={13} />Excel file</button>
);
const dayName = (key: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));
const hourName = (key: string) => { const h = Number(key); return `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`; };
const Split = ({ g }: { g: { answered: number; missed: number } }) => <span className="pd-split" aria-hidden>{g.answered ? <i className="is-lower" style={{ flexGrow: g.answered }} /> : null}{g.missed ? <i className="is-higher" style={{ flexGrow: g.missed }} /> : null}</span>;

/** Stacked bars: answered at the bottom, missed on top. */
function Bars({ slots, name, every }: { slots: Slot[]; name: (key: string) => string; every: number }) {
  const [at, setAt] = useState<number | null>(null), max = Math.max(1, ...slots.map((s) => s.answered + s.missed)), now = at === null ? null : slots[at];
  if (!slots.length) return <p className="mi-empty is-big">No calls in this period.</p>;
  return (
    <div className="cr-bars" onMouseLeave={() => setAt(null)}>
      {slots.map((s, i) => { const total = s.answered + s.missed; return (
        <button key={s.key} className={i === at ? "is-on" : ""} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)} aria-label={`${name(s.key)}: ${s.answered} answered, ${s.missed} missed`}>
          <span className="cr-bar"><span style={{ height: `${(total / max) * 100}%` }}>{s.missed ? <i className="is-higher" style={{ flexGrow: s.missed }} /> : null}{s.answered ? <i className="is-lower" style={{ flexGrow: s.answered }} /> : null}</span></span>
          <small className={(i / every) % 2 ? "is-odd" : ""}>{i % every === 0 ? name(s.key) : ""}</small>
        </button>
      ); })}
      {now && at !== null ? <div className="mi-map-tip pd-tip" style={{ left: `${Math.min(88, Math.max(12, ((at + 0.5) / slots.length) * 100))}%`, top: 0 }}><b>{name(now.key)}</b><span>{now.answered} answered · {now.missed} missed</span><strong>{percent(now.answered + now.missed ? now.answered / (now.answered + now.missed) : null)}</strong></div> : null}
    </div>
  );
}

function Panel({ title, sub, close, children }: { title: string; sub: string; close: () => void; children: ReactNode }) {
  const shut = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    shut.current?.focus(); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); before?.focus?.(); };
  }, [close]);
  return (
    <>
      <div className="mi-scrim is-open" onClick={close} />
      <aside className="mi-ask is-open pd-panel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mi-ask-head"><div><h2>{title}</h2><p>{sub}</p></div><button ref={shut} onClick={close} aria-label="Close"><X size={16} /></button></div>
        <div className="mi-ask-body">{children}</div>
      </aside>
    </>
  );
}
const Log = ({ rows }: { rows: Request[] }) => <ul className="cr-log">{rows.slice(0, 40).map((r) => <li key={r.id}><i className={r.answered ? "is-lower" : "is-higher"} /><div><b>{r.product || r.store}</b><small>{when(r.first)} · {r.taps === 1 ? "1 tap" : `${r.taps} taps`}{r.product ? ` · ${r.store}` : ""}</small><small>{r.answered ? `Answered${r.expert ? ` by ${r.expert}` : ""}${r.seconds ? `, ${lasted(r.seconds)}` : ""}${r.outcome ? `, ${r.outcome.toLowerCase()}` : ""}` : r.reason}</small></div></li>)}</ul>;

function PersonPanel({ p, close }: { p: Person; close: () => void }) {
  return (
    <Panel title={p.name || phoneOf(p.phone)} sub={`Last tried ${when(p.last)}`} close={close}>
      <a className="cr-call" href={`tel:${p.phone}`}><Phone size={14} />Call {phoneOf(p.phone)}</a>
      <p className="cr-brief">Tapped call {p.taps === 1 ? "once" : `${p.taps} times`} without getting through. {p.products.length ? `Wants ${p.products.slice(0, 3).join(", ")}.` : `Called ${p.stores.join(", ")} without picking a product.`} {p.booking ? `Has a call booked for ${when(p.booking.at)}.` : p.spokeBefore ? "Spoke to the team before this." : "Has never reached anyone."}</p>
      <Log rows={p.requests} />
    </Panel>
  );
}
function ProductPanel({ g, rows, people, close, open }: { g: Group; rows: Request[]; people: Person[]; close: () => void; open: (p: Person) => void }) {
  const mine = rows.filter((r) => r.product === g.name), wait = people.filter((p) => p.products.includes(g.name)), list = reasons(mine);
  return (
    <Panel title={g.name} sub={g.stores.join(", ")} close={close}>
      <div><span className="pd-big">{percent(g.rate)}</span><p className="cr-brief">{g.answered} of {g.requests} requests answered. {g.experts.length ? `Answered by ${g.experts.slice(0, 5).join(", ")}${g.experts.length > 5 ? ` and ${g.experts.length - 5} more` : ""}.` : "Nobody has answered a call for this product in this period, so assign someone."}</p></div>
      <Split g={g} />
      {list.length ? <dl className="mi-nums">{list.map((r) => <div key={r.name}><dt>{r.name}</dt><dd>{r.n}</dd></div>)}</dl> : null}
      {wait.length ? <div><h3 className="cr-h3">{wait.length} to call back</h3><ul className="pd-list">{wait.slice(0, 30).map((p) => <PersonLine key={p.phone} p={p} open={open} />)}</ul></div> : null}
    </Panel>
  );
}
const PersonLine = ({ p, open }: { p: Person; open: (p: Person) => void }) => <li><button className="cr-line" onClick={() => open(p)}><span className="mi-prod"><span>{p.name || phoneOf(p.phone)}</span><small>{p.products[0] ?? p.stores[0]}{p.products.length > 1 ? ` +${p.products.length - 1}` : ""} · {when(p.last)}</small></span><b>{p.taps === 1 ? "1 tap" : `${p.taps} taps`}</b></button></li>;
const ProductLine = ({ g, open }: { g: Group; open: (g: Group) => void }) => <li><button className="cr-line" onClick={() => open(g)}><span className="mi-prod"><span>{g.name}</span><small>{g.answered} of {g.requests} answered · {g.noExpert} with no expert online</small></span><b>{g.missed} missed</b></button></li>;

function Table({ head, children, total, more, setMore }: { head: string[]; children: ReactNode; total: number; more: boolean; setMore: (v: boolean) => void }) {
  return (
    <>
      <div className="mi-table-wrap"><table className="mi-table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
      {total > FIRST ? <button className="mi-link pd-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${int(total)}`}</button> : null}
    </>
  );
}

export function CallRateApp({ data: whole }: { data: Data }) {
  const [team, setTeam] = useState(false);
  // EPIK's own and test numbers are left out unless asked for: they would lift the rate and fill the call back list.
  const data = useMemo(() => { if (team) return whole; const out = new Set(whole.team.map((t) => t.phone)), keep = (x: { phone: string }) => !out.has(x.phone); return { ...whole, requests: whole.requests.filter(keep), answered: whole.answered.filter(keep), bookings: whole.bookings.filter(keep) }; }, [whole, team]);
  const [tab, setTab] = useState<Tab>("overview"), [days, setDays] = useState<number>(0), [words, setWords] = useState(""), [more, setMore] = useState(false);
  const [person, setPerson] = useState<Person | null>(null), [product, setProduct] = useState<Group | null>(null), [byTaps, setByTaps] = useState(true), [onlyNobody, setOnlyNobody] = useState(false);
  const [close] = useState(() => () => { setPerson(null); setProduct(null); });
  const now = Date.parse(data.readAt), from = days ? now - days * DAY : 0;
  const rows = useMemo(() => data.requests.filter((r) => r.first >= from), [data, from]);
  const people = useMemo(() => callBacks(rows, data.requests, data.bookings, now), [rows, data, now]);
  const back = useMemo(() => new Set(people.map((p) => p.phone)), [people]);
  const products = useMemo(() => groups(rows, "product", back), [rows, back]), stores = useMemo(() => groups(rows, "store", back), [rows, back]);
  const staff = useMemo(() => experts(data.answered.filter((c) => c.at >= from)), [data, from]);
  const past = useMemo(() => data.bookings.filter((b) => b.at < now && b.at >= from && b.status !== "Booked"), [data, now, from]);
  const c = count(rows), why = reasons(rows), whyMax = Math.max(1, ...why.map((r) => r.n)), waiting = people.filter((p) => !p.booking), nobody = products.filter((g) => !g.answered);
  const rebook = useMemo(() => toRebook(past, data.requests, data.bookings, now), [past, data, now]);
  const held = past.filter((b) => b.status === "Done").length, lost = past.filter((b) => b.status === "Missed"), due = held + lost.length;
  const go = (t: Tab) => { setTab(t); setMore(false); window.scrollTo({ top: 0 }); };
  const openPerson = (p: Person) => { setProduct(null); setPerson(p); };
  const hit = (...parts: string[]) => { const t = parts.join(" ").toLowerCase(), digits = words.replace(/\D/g, ""); return words.toLowerCase().split(/\s+/).every((w) => t.includes(w)) || (digits.length > 3 && t.replace(/\D/g, "").includes(digits)); };
  const cut = <T,>(list: T[]) => (more ? list : list.slice(0, FIRST));

  const fPeople = people.filter((p) => hit(p.phone, p.name, ...p.products, ...p.stores)); if (!byTaps) fPeople.sort((a, b) => b.last - a.last);
  const fProducts = (onlyNobody ? nobody : products).filter((g) => hit(g.name, ...g.stores)), fLost = rebook.filter((r) => hit(r.phone, r.name, ...r.slots.flatMap((b) => [b.product, b.store])));
  const readAt = when(now), noExpert = why.filter((r) => r.name === NO_EXPERT || r.name === NOT_ASSIGNED).reduce((t, r) => t + r.n, 0);

  return (
    <div className="mi pd cr">
      <header className="mi-nav">
        <Link href="/" className="mi-brand" aria-label="EPIK home"><EpikLogo height={15} className="text-[#00239b]" /><span>Open call rate</span></Link>
        <nav className="mi-tabs" aria-label="Pages">{TABS.map(([id, label]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>{label}</button>)}</nav>
        <div className="mi-nav-end"><span className="mi-edition">Read {readAt}</span></div>
      </header>
      <main className="mi-main">
        <div className="mi-page">
          <header className="mi-head">
            <div className="mi-head-text"><h1>Open call rate for KAUSTABH</h1><p>Repeat taps within 30 minutes count as one request.</p></div>
            <div className="mi-head-tools">
              <button className="cr-save" aria-pressed={team} onClick={() => setTeam(!team)}>{team ? "Leave out" : "Include"} {whole.team.length} team numbers</button>
              <div className="mi-seg" role="radiogroup" aria-label="Period">{PERIODS.map(([d, label]) => <button key={d} role="radio" aria-checked={days === d} onClick={() => setDays(d)}>{label}</button>)}</div>
              {tab === "overview" || tab === "stores" ? null : <label className="mi-search"><Search size={14} /><input value={words} onChange={(e) => setWords(e.target.value)} placeholder="Product, store or number" aria-label="Search" /></label>}
            </div>
          </header>

          {tab === "overview" ? (
            <div className="mi-grid pd-grid">
              <div className="mi-kpis">
                <div><span>Open call rate</span><b>{percent(c.rate)}</b><small>{int(c.answered)} of {int(c.requests)} answered</small></div>
                <div><span>Call requests</span><b>{int(c.requests)}</b><small>{int(c.people)} people, {int(c.taps)} taps</small></div>
                <div><span><i className="pd-dot is-higher" />Missed</span><b>{int(c.missed)}</b><small>{int(noExpert)} had no expert online</small></div>
                <div><span>People to call back</span><b>{int(waiting.length)}</b><small>no answer since, none booked</small></div>
              </div>
              <Card title="Requests by day" sub="Tap a bar for the rate." className="pd-hero" end={<span className="cr-key"><i className="pd-dot is-lower" />Answered<i className="pd-dot is-higher" />Missed</span>}><Bars slots={byDay(rows)} name={dayName} every={Math.max(1, Math.ceil(byDay(rows).length / 9))} /></Card>
              <Card title="Do this first" sub="Tap to open the list.">
                <ul className="cr-todo">
                  <li><button onClick={() => go("people")}><b>{int(waiting.length)}</b><span>Call back people still waiting<small>Start with the ones who tapped most</small></span><ArrowRight size={14} /></button></li>
                  <li><button onClick={() => { setOnlyNobody(true); go("products"); }}><b>{int(nobody.length)}</b><span>Assign someone to these products<small>Asked for, but no call answered</small></span><ArrowRight size={14} /></button></li>
                  <li><button onClick={() => go("bookings")}><b>{int(rebook.length)}</b><span>Rebook people whose booked call was missed<small>{due ? `Only ${percent(held / due)} of booked calls took place` : "No booked calls in this period"}</small></span><ArrowRight size={14} /></button></li>
                </ul>
              </Card>
              <Card title="Why calls were missed"><ul className="cr-why">{why.map((r) => <li key={r.name}><span>{r.name}</span><b>{int(r.n)}</b><i><i style={{ width: `${(r.n / whyMax) * 100}%` }} /></i></li>)}</ul></Card>
              <Card title="Requests by hour" sub="India time."><Bars slots={byHour(rows)} name={hourName} every={6} /></Card>
              <Card title="Most missed products" end={<button className="mi-link" onClick={() => { setOnlyNobody(false); go("products"); }}>All</button>}><ul className="pd-list">{products.slice(0, 6).map((g) => <ProductLine key={g.name} g={g} open={setProduct} />)}</ul></Card>
            </div>
          ) : null}

          {tab === "people" ? (
            <Card title={`${int(fPeople.length)} people to call back`} sub="Their last request was missed and nobody has spoken to them since." className="mi-table-card" end={<div className="cr-tools"><div className="mi-seg" role="radiogroup" aria-label="Sort"><button role="radio" aria-checked={byTaps} onClick={() => setByTaps(true)}>Most taps</button><button role="radio" aria-checked={!byTaps} onClick={() => setByTaps(false)}>Newest</button></div><Save name="call-back-list" head={["Phone", "Name", "Products", "Stores", "Taps", "Missed requests", "Last tried", "Why missed", "Reached anyone before", "Booked for"]} rows={() => fPeople.map((p) => [phoneOf(p.phone), p.name, p.products.join("; "), p.stores.join("; "), p.taps, p.missed, when(p.last), p.reason, p.spokeBefore ? "Yes" : "No", p.booking ? when(p.booking.at) : ""])} /></div>}>
              <Table head={["Person", "Wants", "Store", "Taps", "Last tried", "Why missed", "Booked for"]} total={fPeople.length} more={more} setMore={setMore}>{cut(fPeople).map((p) => <tr key={p.phone} onClick={() => setPerson(p)}><td><button className="mi-td-name"><span>{phoneOf(p.phone)}</span>{p.name ? <small>{p.name}</small> : null}</button></td><td className="cr-wide" title={p.products.join(", ")}>{p.products[0] ?? <span className="pd-none">No product</span>}{p.products.length > 1 ? ` +${p.products.length - 1}` : ""}</td><td>{p.stores[0]}</td><td><b>{p.taps}</b></td><td>{when(p.last)}</td><td>{p.reason}</td><td>{p.booking ? when(p.booking.at) : <span className="pd-none">–</span>}</td></tr>)}</Table>
            </Card>
          ) : null}

          {tab === "products" ? (
            <Card title={`${int(fProducts.length)} products`} sub={`${int(nobody.length)} have had no call answered. Tap one for the people waiting.`} className="mi-table-card" end={<div className="cr-tools"><div className="mi-seg" role="radiogroup" aria-label="Show"><button role="radio" aria-checked={!onlyNobody} onClick={() => setOnlyNobody(false)}>All</button><button role="radio" aria-checked={onlyNobody} onClick={() => setOnlyNobody(true)}>No call answered</button></div><Save name="products-open-call-rate" head={["Product", "Stores", "Requests", "Answered", "Missed", "Open call rate", "No expert online", "People to call back", "Answered by"]} rows={() => fProducts.map((g) => [g.name, g.stores.join("; "), g.requests, g.answered, g.missed, percent(g.rate), g.noExpert, g.waiting, g.experts.join("; ") || "Nobody"])} /></div>}>
              <Table head={["Product", "Requests", "Answered", "Rate", "No expert online", "To call back", "Answered by"]} total={fProducts.length} more={more} setMore={setMore}>{cut(fProducts).map((g) => <tr key={g.name} onClick={() => setProduct(g)}><td><button className="mi-td-name" title={g.name}><span>{g.name}</span></button></td><td><b>{g.requests}</b></td><td>{g.answered}</td><td><span className="cr-rate"><Split g={g} />{percent(g.rate)}</span></td><td>{g.noExpert}</td><td>{g.waiting}</td><td className="cr-wide">{g.experts.length ? g.experts.slice(0, 2).join(", ") + (g.experts.length > 2 ? ` +${g.experts.length - 2}` : "") : <b className="pd-gap is-higher">Nobody</b>}</td></tr>)}</Table>
            </Card>
          ) : null}

          {tab === "stores" ? (
            <div className="cr-two">
              <Card title="Stores" sub="Most missed first." className="mi-table-card" end={<Save name="stores-open-call-rate" head={["Store", "Requests", "Answered", "Missed", "Open call rate", "No expert online", "People to call back"]} rows={() => stores.map((g) => [g.name, g.requests, g.answered, g.missed, percent(g.rate), g.noExpert, g.waiting])} />}>
                <Table head={["Store", "Requests", "Missed", "Rate", "No expert online"]} total={0} more setMore={setMore}>{stores.map((g) => <tr key={g.name}><td>{g.name}</td><td><b>{g.requests}</b></td><td>{g.missed}</td><td><span className="cr-rate"><Split g={g} />{percent(g.rate)}</span></td><td>{g.noExpert}</td></tr>)}</Table>
              </Card>
              <Card title="Experts" sub="Every answered call. Short means under 30 seconds." className="mi-table-card">
                <Table head={["Expert", "Answered", "Average", "Short"]} total={0} more setMore={setMore}>{staff.map((e) => <tr key={e.name}><td>{e.name}</td><td><b>{e.calls}</b></td><td>{lasted(e.seconds)}</td><td>{e.short}</td></tr>)}</Table>
              </Card>
              <Card title="Numbers left out as team or test" sub={`They called ${TEAM_STORES} or more stores, or are one digit repeated. Check none is a customer.`} className="mi-table-card">
                <Table head={["Number", "Stores called", "Taps"]} total={0} more setMore={setMore}>{whole.team.map((t) => <tr key={t.phone}><td>{phoneOf(t.phone)}</td><td>{t.stores}</td><td>{t.taps}</td></tr>)}</Table>
              </Card>
            </div>
          ) : null}

          {tab === "bookings" ? (
            <>
              <div className="mi-kpis cr-kpis">
                <div><span>Booked calls that took place</span><b>{percent(due ? held / due : null)}</b><small>{int(held)} of {int(due)}</small></div>
                <div><span><i className="pd-dot is-higher" />Missed</span><b>{int(lost.length)}</b><small>{int(new Set(lost.map((b) => b.phone)).size)} people</small></div>
                <div><span>Cancelled</span><b>{int(past.length - due)}</b><small>left out of the rate</small></div>
                <div><span>Coming up</span><b>{int(data.bookings.filter((b) => b.status === "Booked" && b.at >= now).length)}</b><small>booked after {readAt}</small></div>
              </div>
              <Card title={`${int(fLost.length)} people to rebook`} sub="Their booked call was missed, and nobody has spoken to them since. Newest first." className="mi-table-card" end={<Save name="people-to-rebook" head={["Phone", "Name", "Booked for", "Product", "Store", "Expert", "Missed bookings"]} rows={() => fLost.map((r) => [phoneOf(r.phone), r.name, when(r.slots[0].at), r.slots[0].product, r.slots[0].store, r.slots[0].expert, r.slots.length])} />}>
                <Table head={["Person", "Booked for", "Product", "Store", "Expert", "Missed"]} total={fLost.length} more={more} setMore={setMore}>{cut(fLost).map((r) => { const b = r.slots[0]; return <tr key={r.phone}><td><a className="mi-td-name" href={`tel:${r.phone}`}><span>{phoneOf(r.phone)}</span>{r.name ? <small>{r.name}</small> : null}</a></td><td>{when(b.at)}</td><td className="cr-wide">{b.product || <span className="pd-none">No product</span>}</td><td>{b.store}</td><td>{b.expert || <b className="pd-gap is-higher">Nobody</b>}</td><td>{r.slots.length}</td></tr>; })}</Table>
              </Card>
            </>
          ) : null}
          <p className="mi-note">Read from the Cockpit calls and booked calls pages on {readAt}. A request is answered if any tap in it was answered. A product with no answer may still have an expert assigned who was offline. {team ? "Team and test numbers are included." : `${whole.team.length} numbers that look like team or test phones are left out.`}</p>
        </div>
      </main>
      {product ? <ProductPanel g={product} rows={rows} people={people} close={close} open={openPerson} /> : null}
      {person ? <PersonPanel p={person} close={close} /> : null}
    </div>
  );
}
