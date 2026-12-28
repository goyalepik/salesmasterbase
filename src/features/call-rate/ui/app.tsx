"use client";

import { ArrowRight, Download, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { EpikLogo } from "@/features/brand/epik-logo";
import { NO_EXPERT, NOT_ASSIGNED, TEAM_STORES, bookingRows, byDay, byHour, callBacks, callRows, count, dayOf, experts, groups, hasNumber, hourOf, int, lasted, percent, phoneOf, reasons, toRebook, when, type Booking, type Call, type Group, type Request } from "../domain";
import { Bars, PersonPanel, Save, SlicePanel, Split, dayName, slotHour, type Kind, type View } from "./slice";

// Same look as Market Intel (its market.css is loaded on this page too). Blue = answered, orange = missed.

type Data = { readAt: string; cockpitAt: string; live: boolean; requests: Request[]; answered: Call[]; bookings: Booking[]; team: { phone: string; stores: number; taps: number }[] };
type Tab = "overview" | "people" | "products" | "stores" | "bookings";
const TABS: [Tab, string][] = [["overview", "Overview"], ["people", "Call back"], ["products", "Products"], ["stores", "Stores and experts"], ["bookings", "Booked calls"]];
const PERIODS = [[0, "All"], [30, "30 days"], [7, "7 days"], [1, "24 hours"]] as const;
const FIRST = 60, DAY = 86_400_000;

const Card = ({ title, sub, end, className = "", children }: { title: string; sub?: string; end?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`mi-card ${className}`}><div className="mi-card-head"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{end}</div><div className="mi-card-body">{children}</div></section>
);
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
  const [views, setViews] = useState<View[]>([]), [byTaps, setByTaps] = useState(true), [onlyNobody, setOnlyNobody] = useState(false);
  const [close] = useState(() => () => setViews([]));
  const now = Date.parse(data.readAt), from = days ? now - days * DAY : 0;
  const rows = useMemo(() => data.requests.filter((r) => r.first >= from), [data, from]);
  // Without a phone number nobody can call back, so those people are only counted.
  const missedAll = useMemo(() => callBacks(rows, data.requests, data.bookings, now), [rows, data, now]);
  const people = useMemo(() => missedAll.filter((p) => hasNumber(p.phone)), [missedAll]), noNumber = missedAll.length - people.length;
  const owed = useMemo(() => new Set(people.map((p) => p.phone)), [people]);
  const products = useMemo(() => groups(rows, "product", owed), [rows, owed]), stores = useMemo(() => groups(rows, "store", owed), [rows, owed]);
  const staff = useMemo(() => experts(data.answered.filter((c) => c.at >= from)), [data, from]);
  const past = useMemo(() => data.bookings.filter((b) => b.at < now && b.at >= from && b.status !== "Booked"), [data, now, from]);
  const c = count(rows), why = reasons(rows), whyMax = Math.max(1, ...why.map((r) => r.n)), waiting = people.filter((p) => !p.booking), nobody = products.filter((g) => !g.answered);
  const rebook = useMemo(() => toRebook(past, data.requests, data.bookings, now), [past, data, now]);
  const held = past.filter((b) => b.status === "Done").length, lost = past.filter((b) => b.status === "Missed"), due = held + lost.length;
  const go = (t: Tab) => { setTab(t); setMore(false); window.scrollTo({ top: 0 }); };
  const open = (v: View) => setViews((old) => [...old, v]), back = () => setViews((old) => old.slice(0, -1)), view = views.at(-1);
  const show = (title: string, list: Request[], kind: Kind = "requests") => open({ title, rows: list, kind }), booked = (title: string, list: Booking[]) => show(title, bookingRows(list), "bookings");
  const openProduct = (g: Group) => show(g.name, rows.filter((r) => r.product === g.name));
  const names = useMemo(() => new Map(whole.bookings.filter((b) => b.name).map((b) => [b.phone, b.name])), [whole]);
  const all = useMemo(() => ({ requests: rows, calls: callRows(data.answered.filter((x) => x.at >= from)), bookings: bookingRows(past) }), [rows, data, from, past]);
  const upcoming = data.bookings.filter((b) => b.status === "Booked" && b.at >= now);
  const hit = (...parts: string[]) => { const t = parts.join(" ").toLowerCase(), digits = words.replace(/\D/g, ""); return words.toLowerCase().split(/\s+/).every((w) => t.includes(w)) || (digits.length > 3 && t.replace(/\D/g, "").includes(digits)); };
  const cut = <T,>(list: T[]) => (more ? list : list.slice(0, FIRST));

  const fPeople = people.filter((p) => hit(p.phone, p.name, ...p.products, ...p.stores)); if (!byTaps) fPeople.sort((a, b) => b.last - a.last);
  const fProducts = (onlyNobody ? nobody : products).filter((g) => hit(g.name, ...g.stores)), fLost = rebook.filter((r) => hit(r.phone, r.name, ...r.slots.flatMap((b) => [b.product, b.store])));
  const readAt = when(now), cockpitAt = when(Date.parse(data.cockpitAt)), noExpert = why.filter((r) => r.name === NO_EXPERT || r.name === NOT_ASSIGNED).reduce((t, r) => t + r.n, 0);

  return (
    <div className="mi pd cr">
      <header className="mi-nav">
        <Link href="/" className="mi-brand" aria-label="EPIK home"><EpikLogo height={15} className="text-[#00239b]" /><span>Open call rate</span></Link>
        <nav className="mi-tabs" aria-label="Pages">{TABS.map(([id, label]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>{label}</button>)}</nav>
        <div className="mi-nav-end"><span className="mi-edition">{data.live ? `Up to date, ${readAt}` : `Read ${readAt}`}</span></div>
      </header>
      <main className="mi-main">
        <div className="mi-page">
          <header className="mi-head">
            <div className="mi-head-text"><h1>Open call rate for KAUSTABH</h1><p>Repeat taps within 30 minutes count as one request.</p></div>
            <div className="mi-head-tools">
              <span className="cr-export"><a className="cr-save" href="/api/call-rate/export" download><Download size={13} />Export all calls</a><a className="cr-save" href="/api/call-rate/export?type=csv" download aria-label="Export all calls as CSV">CSV</a></span>
              <button className="cr-save" aria-pressed={team} onClick={() => setTeam(!team)}>{team ? "Leave out" : "Include"} {whole.team.length} team numbers</button>
              <div className="mi-seg" role="radiogroup" aria-label="Period">{PERIODS.map(([d, label]) => <button key={d} role="radio" aria-checked={days === d} onClick={() => setDays(d)}>{label}</button>)}</div>
              {tab === "overview" || tab === "stores" ? null : <label className="mi-search"><Search size={14} /><input value={words} onChange={(e) => setWords(e.target.value)} placeholder="Product, store or number" aria-label="Search" /></label>}
            </div>
          </header>

          {tab === "overview" ? (
            <div className="mi-grid pd-grid">
              <div className="mi-kpis">
                <button className="sp-tile" onClick={() => show("Answered requests", rows.filter((r) => r.answered))}><span>Open call rate</span><b>{percent(c.rate)}</b><small>{int(c.answered)} of {int(c.requests)} answered</small></button>
                <button className="sp-tile" onClick={() => show("All call requests", rows)}><span>Call requests</span><b>{int(c.requests)}</b><small>{int(c.people)} people, {int(c.taps)} taps</small></button>
                <button className="sp-tile" onClick={() => show("Missed requests", rows.filter((r) => !r.answered))}><span><i className="pd-dot is-higher" />Missed</span><b>{int(c.missed)}</b><small>{int(noExpert)} had no expert online</small></button>
                <button className="sp-tile" onClick={() => go("people")}><span>People to call back</span><b>{int(waiting.length)}</b><small>no answer since, none booked</small></button>
              </div>
              <Card title="Requests by day" sub="Tap a day to see who called and why they were missed." className="pd-hero" end={<span className="cr-key"><i className="pd-dot is-lower" />Answered<i className="pd-dot is-higher" />Missed</span>}><Bars slots={byDay(rows)} name={dayName} pick={(k) => show(dayName(k), rows.filter((r) => dayOf(r.first) === k))} every={Math.max(1, Math.ceil(byDay(rows).length / 9))} /></Card>
              <Card title="Do this first" sub="Tap to open the list.">
                <ul className="cr-todo">
                  <li><button onClick={() => go("people")}><b>{int(waiting.length)}</b><span>Call back people still waiting<small>Start with the ones who tapped most</small></span><ArrowRight size={14} /></button></li>
                  <li><button onClick={() => { setOnlyNobody(true); go("products"); }}><b>{int(nobody.length)}</b><span>Assign someone to these products<small>Asked for, but no call answered</small></span><ArrowRight size={14} /></button></li>
                  <li><button onClick={() => go("bookings")}><b>{int(rebook.length)}</b><span>Rebook people whose booked call was missed<small>{due ? `Only ${percent(held / due)} of booked calls took place` : "No booked calls in this period"}</small></span><ArrowRight size={14} /></button></li>
                </ul>
              </Card>
              <Card title="Why calls were missed" sub="Tap a reason to see who, where and what to do."><ul className="cr-why">{why.map((r) => <li key={r.name}><button onClick={() => show(r.name, rows.filter((x) => !x.answered && x.reason === r.name))}><span>{r.name}</span><b>{int(r.n)}</b><i><i style={{ width: `${(r.n / whyMax) * 100}%` }} /></i></button></li>)}</ul></Card>
              <Card title="Requests by hour" sub="India time. Tap an hour."><Bars slots={byHour(rows)} name={slotHour} every={6} pick={(k) => show(`${slotHour(k)} to ${slotHour(String(Number(k) + 1))}`, rows.filter((r) => String(hourOf(r.first)) === k))} /></Card>
              <Card title="Most missed products" end={<button className="mi-link" onClick={() => { setOnlyNobody(false); go("products"); }}>All</button>}><ul className="pd-list">{products.slice(0, 6).map((g) => <ProductLine key={g.name} g={g} open={openProduct} />)}</ul></Card>
            </div>
          ) : null}

          {tab === "people" ? (
            <Card title={`${int(fPeople.length)} people to call back`} sub={`Their last request was missed and nobody has spoken to them since.${noNumber ? ` ${int(noNumber)} more have no phone number in PostHog.` : ""}`} className="mi-table-card" end={<div className="cr-tools"><div className="mi-seg" role="radiogroup" aria-label="Sort"><button role="radio" aria-checked={byTaps} onClick={() => setByTaps(true)}>Most taps</button><button role="radio" aria-checked={!byTaps} onClick={() => setByTaps(false)}>Newest</button></div><Save name="call-back-list" head={["Phone", "Name", "Products", "Stores", "Taps", "Missed requests", "Last tried", "Why missed", "Reached anyone before", "Booked for"]} rows={() => fPeople.map((p) => [phoneOf(p.phone), p.name, p.products.join("; "), p.stores.join("; "), p.taps, p.missed, when(p.last), p.reason, p.spokeBefore ? "Yes" : "No", p.booking ? when(p.booking.at) : ""])} /></div>}>
              <Table head={["Person", "Wants", "Store", "Taps", "Last tried", "Why missed", "Booked for"]} total={fPeople.length} more={more} setMore={setMore}>{cut(fPeople).map((p) => <tr key={p.phone} onClick={() => open({ phone: p.phone })}><td><button className="mi-td-name"><span>{phoneOf(p.phone)}</span>{p.name ? <small>{p.name}</small> : null}</button></td><td className="cr-wide" title={p.products.join(", ")}>{p.products[0] ?? <span className="pd-none">No product</span>}{p.products.length > 1 ? ` +${p.products.length - 1}` : ""}</td><td>{p.stores[0]}</td><td><b>{p.taps}</b></td><td>{when(p.last)}</td><td>{p.reason}</td><td>{p.booking ? when(p.booking.at) : <span className="pd-none">–</span>}</td></tr>)}</Table>
            </Card>
          ) : null}

          {tab === "products" ? (
            <Card title={`${int(fProducts.length)} products`} sub={`${int(nobody.length)} have had no call answered. Tap one for the people waiting.`} className="mi-table-card" end={<div className="cr-tools"><div className="mi-seg" role="radiogroup" aria-label="Show"><button role="radio" aria-checked={!onlyNobody} onClick={() => setOnlyNobody(false)}>All</button><button role="radio" aria-checked={onlyNobody} onClick={() => setOnlyNobody(true)}>No call answered</button></div><Save name="products-open-call-rate" head={["Product", "Stores", "Requests", "Answered", "Missed", "Open call rate", "No expert online", "People to call back", "Answered by"]} rows={() => fProducts.map((g) => [g.name, g.stores.join("; "), g.requests, g.answered, g.missed, percent(g.rate), g.noExpert, g.waiting, g.experts.join("; ") || (g.answered ? "Not known" : "Nobody")])} /></div>}>
              <Table head={["Product", "Requests", "Answered", "Rate", "No expert online", "To call back", "Answered by"]} total={fProducts.length} more={more} setMore={setMore}>{cut(fProducts).map((g) => <tr key={g.name} onClick={() => openProduct(g)}><td><button className="mi-td-name" title={g.name}><span>{g.name}</span></button></td><td><b>{g.requests}</b></td><td>{g.answered}</td><td><span className="cr-rate"><Split g={g} />{percent(g.rate)}</span></td><td>{g.noExpert}</td><td>{g.waiting}</td><td className="cr-wide">{g.experts.length ? g.experts.slice(0, 2).join(", ") + (g.experts.length > 2 ? ` +${g.experts.length - 2}` : "") : g.answered ? <span className="pd-none">Not known</span> : <b className="pd-gap is-higher">Nobody</b>}</td></tr>)}</Table>
            </Card>
          ) : null}

          {tab === "stores" ? (
            <div className="cr-two">
              <Card title="Stores" sub="Most missed first. Tap one." className="mi-table-card" end={<Save name="stores-open-call-rate" head={["Store", "Requests", "Answered", "Missed", "Open call rate", "No expert online", "People to call back"]} rows={() => stores.map((g) => [g.name, g.requests, g.answered, g.missed, percent(g.rate), g.noExpert, g.waiting])} />}>
                <Table head={["Store", "Requests", "Missed", "Rate", "No expert online"]} total={0} more setMore={setMore}>{stores.map((g) => <tr key={g.name} onClick={() => show(g.name, rows.filter((r) => r.store === g.name))}><td><button className="mi-td-name"><span>{g.name}</span></button></td><td><b>{g.requests}</b></td><td>{g.missed}</td><td><span className="cr-rate"><Split g={g} />{percent(g.rate)}</span></td><td>{g.noExpert}</td></tr>)}</Table>
              </Card>
              <Card title="Experts" sub={`Answered calls up to ${cockpitAt}. Short means under 30 seconds. Tap one.`} className="mi-table-card">
                <Table head={["Expert", "Answered", "Average", "Short"]} total={0} more setMore={setMore}>{staff.map((e) => <tr key={e.name} onClick={() => show(`Calls by ${e.name}`, all.calls.filter((r) => r.expert === e.name), "calls")}><td><button className="mi-td-name"><span>{e.name}</span></button></td><td><b>{e.calls}</b></td><td>{lasted(e.seconds)}</td><td>{e.short}</td></tr>)}</Table>
              </Card>
              <Card title="Numbers left out as team or test" sub={`They called ${TEAM_STORES} or more stores, or are one digit repeated. Check none is a customer.`} className="mi-table-card">
                <Table head={["Number", "Stores called", "Taps"]} total={0} more setMore={setMore}>{whole.team.map((t) => <tr key={t.phone} onClick={() => open({ phone: t.phone })}><td><button className="mi-td-name"><span>{phoneOf(t.phone)}</span></button></td><td>{t.stores}</td><td>{t.taps}</td></tr>)}</Table>
              </Card>
            </div>
          ) : null}

          {tab === "bookings" ? (
            <>
              <div className="mi-kpis cr-kpis">
                <button className="sp-tile" onClick={() => booked("Booked calls", past.filter((b) => b.status !== "Cancelled"))}><span>Booked calls that took place</span><b>{percent(due ? held / due : null)}</b><small>{int(held)} of {int(due)}</small></button>
                <button className="sp-tile" onClick={() => booked("Missed booked calls", lost)}><span><i className="pd-dot is-higher" />Missed</span><b>{int(lost.length)}</b><small>{int(new Set(lost.map((b) => b.phone)).size)} people</small></button>
                <button className="sp-tile" onClick={() => booked("Cancelled booked calls", past.filter((b) => b.status === "Cancelled"))}><span>Cancelled</span><b>{int(past.length - due)}</b><small>left out of the rate</small></button>
                <button className="sp-tile" onClick={() => booked("Coming up", upcoming)}><span>Coming up</span><b>{int(upcoming.length)}</b><small>booked after {readAt}</small></button>
              </div>
              <Card title={`${int(fLost.length)} people to rebook`} sub={`Their booked call was missed, and nobody has spoken to them since. Bookings are up to ${cockpitAt}.`} className="mi-table-card" end={<Save name="people-to-rebook" head={["Phone", "Name", "Booked for", "Product", "Store", "Expert", "Missed bookings"]} rows={() => fLost.map((r) => [phoneOf(r.phone), r.name, when(r.slots[0].at), r.slots[0].product, r.slots[0].store, r.slots[0].expert, r.slots.length])} />}>
                <Table head={["Person", "Booked for", "Product", "Store", "Expert", "Missed"]} total={fLost.length} more={more} setMore={setMore}>{cut(fLost).map((r) => { const b = r.slots[0]; return <tr key={r.phone} onClick={() => open({ phone: r.phone })}><td><button className="mi-td-name"><span>{phoneOf(r.phone)}</span>{r.name ? <small>{r.name}</small> : null}</button></td><td>{when(b.at)}</td><td className="cr-wide">{b.product || <span className="pd-none">No product</span>}</td><td>{b.store}</td><td>{b.expert || <b className="pd-gap is-higher">Nobody</b>}</td><td>{r.slots.length}</td></tr>; })}</Table>
              </Card>
            </>
          ) : null}
          <p className="mi-note">{data.live ? `Calls up to ${cockpitAt} are from the Cockpit. Later calls come from PostHog, read again every 15 minutes. PostHog sees about 9 in 10 calls, and does not know expert names, call results or new bookings.` : `Read from the Cockpit on ${cockpitAt}. PostHog did not answer just now, so later calls are missing.`} A request is answered if any tap in it was answered. A product with no answer may still have an expert assigned who was offline. {team ? "Team and test numbers are included." : `${whole.team.length} numbers that look like team or test phones are left out.`}</p>
        </div>
      </main>
      {!view ? null : "phone" in view
        ? <PersonPanel phone={view.phone} requests={whole.requests} bookings={whole.bookings} now={now} people={people} names={names} close={close} back={views.length > 1 ? back : undefined} />
        : <SlicePanel key={`${views.length}:${view.title}`} view={view} people={people} names={names} period={PERIODS.find(([d]) => d === days)![0] ? `Last ${PERIODS.find(([d]) => d === days)![1]}` : "Whole period"} all={all} open={open} close={close} back={views.length > 1 ? back : undefined} />}
    </div>
  );
}
