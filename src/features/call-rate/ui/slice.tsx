"use client";

import { Download, Phone } from "lucide-react";
import { useMemo, useState } from "react";
import { Block, Lines, Rank, SidePanel, type Bit } from "@/features/market/side-panel";
import { ADVICE, byDay, byHour, count, csv, findings, hasNumber, hourName, hourOf, dayOf, int, lasted, parts, percent, phoneOf, when, type Booking, type Part, type Person, type Request, type Slot } from "../domain";

import { CAUSES, CAUSE_INFO, type Cause, type HourCell } from "../roster";

// What opens when any number on the call page is tapped: a group of requests broken down, or one person.

const INFO = new Map((Object.keys(CAUSES) as Cause[]).map((k) => [CAUSES[k] as string, CAUSE_INFO[k]]));

export type Kind = "requests" | "calls" | "bookings";
export type View = { title: string; rows: Request[]; kind: Kind } | { phone: string } | { cell: HourCell };
const WORDS: Record<Kind, { one: string; many: string; yes: string }> = {
  requests: { one: "request", many: "requests", yes: "answered" }, calls: { one: "call", many: "calls", yes: "answered" }, bookings: { one: "booked call", many: "booked calls", yes: "took place" },
};

export const Save = ({ name, head, rows }: { name: string; head: string[]; rows: () => (string | number)[][] }) => (
  <button className="cr-save" onClick={() => { const url = URL.createObjectURL(new Blob([csv(head, rows())], { type: "text/csv;charset=utf-8" })), a = document.createElement("a"); a.href = url; a.download = `${name}.csv`; a.click(); URL.revokeObjectURL(url); }}><Download size={13} />Excel file</button>
);
export const Split = ({ g }: { g: { answered: number; missed: number } }) => <span className="pd-split" aria-hidden>{g.answered ? <i className="is-lower" style={{ flexGrow: g.answered }} /> : null}{g.missed ? <i className="is-higher" style={{ flexGrow: g.missed }} /> : null}</span>;
export const dayName = (key: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));
export const slotHour = (key: string) => hourName(Number(key));

/** Stacked bars: answered at the bottom, missed on top. Tapping one opens it. */
export function Bars({ slots, name, every, pick, yes = "answered" }: { slots: Slot[]; name: (key: string) => string; every: number; pick: (key: string) => void; yes?: string }) {
  const [at, setAt] = useState<number | null>(null), max = Math.max(1, ...slots.map((s) => s.answered + s.missed)), now = at === null ? null : slots[at];
  if (!slots.length) return <p className="mi-empty is-big">No calls in this period.</p>;
  return (
    <div className="cr-bars" onMouseLeave={() => setAt(null)}>
      {slots.map((s, i) => { const total = s.answered + s.missed; return (
        <button key={s.key} className={i === at ? "is-on" : ""} disabled={!total} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => pick(s.key)} aria-label={`${name(s.key)}: ${s.answered} ${yes}, ${s.missed} missed. Open`}>
          <span className="cr-bar"><span style={{ height: `${(total / max) * 100}%` }}>{s.missed ? <i className="is-higher" style={{ flexGrow: s.missed }} /> : null}{s.answered ? <i className="is-lower" style={{ flexGrow: s.answered }} /> : null}</span></span>
          <small className={(i / every) % 2 ? "is-odd" : ""}>{i % every === 0 ? name(s.key) : ""}</small>
        </button>
      ); })}
      {now && at !== null ? <div className="mi-map-tip pd-tip" style={{ left: `${Math.min(88, Math.max(12, ((at + 0.5) / slots.length) * 100))}%`, top: 0 }}><b>{name(now.key)}</b><span>{now.answered} {yes} · {now.missed} missed</span><strong>{percent(now.answered + now.missed ? now.answered / (now.answered + now.missed) : null)}</strong></div> : null}
    </div>
  );
}

type Shared = { people: Person[]; names: Map<string, string>; period: string; all: Record<Kind, Request[]>; open: (v: View) => void; close: () => void; back?: () => void };

export function SlicePanel({ view, people, names, period, all, open, close, back }: Shared & { view: Extract<View, { rows: Request[] }> }) {
  const { title, rows, kind } = view, w = WORDS[kind], c = count(rows), mixed = c.answered > 0 && c.missed > 0, [more, setMore] = useState(false);
  const by = useMemo(() => ({ product: parts(rows, (r) => r.product), store: parts(rows, (r) => r.store), expert: parts(rows, (r) => r.expert), reason: parts(rows, (r) => r.reason), who: parts(rows.flatMap((r) => (r.who ?? []).map((name) => ({ ...r, who: [name] }))), (r) => r.who?.[0] ?? "") }), [rows]);
  const waiting = useMemo(() => new Map(people.map((p) => [p.phone, p])), [people]);
  const who = useMemo(() => {
    const map = new Map<string, { phone: string; taps: number; last: Request }>();
    for (const r of rows) { const p = map.get(r.phone); if (!p) map.set(r.phone, { phone: r.phone, taps: r.taps, last: r }); else { p.taps += r.taps; if (r.last > p.last.last) p.last = r; } }
    return [...map.values()].sort((a, b) => Number(waiting.has(b.phone)) - Number(waiting.has(a.phone)) || b.taps - a.taps || b.last.last - a.last.last);
  }, [rows, waiting]);
  const lines = useMemo(() => findings(rows, all[kind], w.many), [rows, all, kind, w.many]);
  const wait = who.filter((p) => waiting.has(p.phone)).length, talk = rows.filter((r) => r.answered && r.seconds), days = byDay(rows);
  const narrow = (name: string, keep: (r: Request) => boolean) => open({ title: `${name} · ${title}`, rows: rows.filter(keep), kind });
  const bits = (list: Part[]): Bit[] => list.map((p) => ({ name: p.name, n: p.n, note: mixed ? `${p.answered} of ${p.n} ${w.yes}` : `${int(p.n)} · ${percent(p.n / rows.length)}`, split: [{ n: p.answered, tone: "var(--lower)" }, { n: p.missed, tone: "var(--higher)" }] }));
  const ours = by.reason.length === 1 && !c.answered && rows[0].who ? INFO.get(by.reason[0].name) : undefined;
  const advice = by.reason.length === 1 && !c.answered ? (ours?.todo ?? ADVICE[by.reason[0].name]) : mixed && kind === "requests" && c.requests >= 3 && c.rate! < 0.4 ? "Fewer than 4 in 10 got through. Start with the biggest reason below." : !c.answered && kind === "requests" && by.product.length === 1 ? "Nobody answered any of these. Assign someone to this product." : undefined;
  return (
    <SidePanel title={title} sub={period} close={close} back={back} id={title}>
      <div>
        <span className="sp-big">{mixed ? percent(c.rate) : int(c.requests)}</span>
        <p className="sp-say">{mixed ? `${int(c.answered)} of ${int(c.requests)} ${w.many} ${w.yes}` : `${c.requests === 1 ? w.one : w.many} from ${c.people === 1 ? "1 person" : `${int(c.people)} people`}`}{wait && kind !== "bookings" ? `. ${int(wait)} still ${wait === 1 ? "needs" : "need"} a call back` : ""}{talk.length && !c.missed ? `. Usual talk ${lasted(talk.reduce((t, r) => t + r.seconds, 0) / talk.length)}` : ""}.</p>
      </div>
      {mixed ? <Split g={c} /> : null}
      {advice ? <p className="sp-do"><b>What to do: </b>{advice}</p> : null}
      {ours ? <p className="sp-say"><b>How we know: </b>{ours.how}</p> : null}
      <Lines lines={lines} />
      {by.reason.length > 1 ? <Block title="Why they were missed"><Rank bits={by.reason.map((p) => ({ name: p.name, n: p.n, note: `${int(p.n)} · ${percent(p.n / c.missed)}`, split: [{ n: 1, tone: "var(--higher)" }] }))} pick={(name) => narrow(name, (r) => r.reason === name)} /></Block> : null}
      {by.who.length ? <Block title="CDEs on duty for the missed calls"><Rank bits={by.who.map((p) => ({ name: p.name, n: p.n, split: [{ n: 1, tone: "var(--higher)" }] }))} pick={(name) => narrow(name, (r) => Boolean(r.who?.includes(name)))} /></Block> : null}
      {by.product.length > 1 ? <Block title="Products"><Rank bits={bits(by.product)} pick={(name) => narrow(name, (r) => r.product === name)} /></Block> : null}
      {by.store.length > 1 ? <Block title="Stores"><Rank bits={bits(by.store)} pick={(name) => narrow(name, (r) => r.store === name)} /></Block> : null}
      {by.expert.length > 1 || (by.expert.length && mixed) ? <Block title={kind === "bookings" ? "Experts booked" : "Answered by"}><Rank bits={kind === "bookings" ? bits(by.expert) : by.expert.map((p) => ({ name: p.name, n: p.n, split: [{ n: 1, tone: "var(--lower)" }] }))} pick={(name) => narrow(name, (r) => r.expert === name)} /></Block> : null}
      {rows.length > 4 && parts(rows, (r) => String(hourOf(r.first))).length > 1 ? <Block title="By hour, India time"><div className="cr-mini"><Bars slots={byHour(rows)} name={slotHour} every={6} yes={w.yes} pick={(k) => narrow(slotHour(k), (r) => String(hourOf(r.first)) === k)} /></div></Block> : null}
      {rows.length > 4 && days.length > 1 ? <Block title="By day"><div className="cr-mini"><Bars slots={days} name={dayName} every={Math.max(1, Math.ceil(days.length / 6))} yes={w.yes} pick={(k) => narrow(dayName(k), (r) => dayOf(r.first) === k)} /></div></Block> : null}
      <Block title={c.people === 1 ? "1 person" : `${int(c.people)} people`} end={<Save name="people" head={["Phone", "Name", "Product", "Store", "Taps", "Last tried", "Result", "Needs a call back"]} rows={() => who.map((p) => [phoneOf(p.phone), names.get(p.phone) ?? "", p.last.product, p.last.store, p.taps, when(p.last.last), p.last.answered ? w.yes : p.last.reason, waiting.has(p.phone) ? "Yes" : "No"])} />}>
        <ul className="pd-list">{who.slice(0, more ? undefined : 12).map((p) => <li key={p.phone}><button className="cr-line" onClick={() => open({ phone: p.phone })}><span className="mi-prod"><span>{names.get(p.phone) ?? phoneOf(p.phone)}</span><small>{p.last.product || p.last.store} · {when(p.last.last)}</small></span><b>{waiting.has(p.phone) ? <em>Call back</em> : null}{kind === "requests" ? (p.taps === 1 ? "1 tap" : `${p.taps} taps`) : null}</b></button></li>)}</ul>
        {who.length > 12 ? <button className="mi-link sp-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${int(who.length)}`}</button> : null}
      </Block>
    </SidePanel>
  );
}

export function PersonPanel({ phone, requests, bookings, now, people, names, close, back }: Pick<Shared, "people" | "names" | "close" | "back"> & { phone: string; requests: Request[]; bookings: Booking[]; now: number }) {
  const mine = requests.filter((r) => r.phone === phone), slots = bookings.filter((b) => b.phone === phone).sort((a, b) => b.at - a.at), c = count(mine), wait = people.find((p) => p.phone === phone), next = slots.filter((b) => b.status === "Booked" && b.at > now).at(-1);
  const wants = parts(mine, (r) => r.product).map((p) => p.name), name = names.get(phone);
  return (
    <SidePanel title={name ?? phoneOf(phone)} sub={mine.length ? `Last tried ${when(mine[0].last)}` : "Booked a call"} close={close} back={back} id={phone}>
      {hasNumber(phone) ? <a className="cr-call" href={`tel:${phone}`}><Phone size={14} />Call {phoneOf(phone)}</a> : null}
      <p className="sp-say">{mine.length ? `Tapped call ${c.taps === 1 ? "once" : `${c.taps} times`}, in ${c.requests === 1 ? "1 request" : `${c.requests} requests`}. ${c.answered ? `${c.answered} answered.` : "Has never reached anyone."} ` : ""}{wants.length ? `Wants ${wants.slice(0, 3).join(", ")}${wants.length > 3 ? ` and ${wants.length - 3} more` : ""}. ` : ""}{next ? `Has a call booked for ${when(next.at)}.` : wait ? "Still needs a call back." : ""}</p>
      {slots.length ? <Block title="Booked calls"><ul className="cr-log">{slots.slice(0, 20).map((b, i) => <li key={i}><i className={b.status === "Done" ? "is-lower" : b.status === "Missed" ? "is-higher" : "is-same"} /><div><b>{b.product || b.store}</b><small>{when(b.at)} · {b.status === "Done" ? "Took place" : b.status}{b.expert ? ` · ${b.expert}` : ""}</small></div></li>)}</ul></Block> : null}
      {mine.length ? <Block title="Every request"><ul className="cr-log">{mine.slice(0, 40).map((r) => <li key={r.id}><i className={r.answered ? "is-lower" : "is-higher"} /><div><b>{r.product || r.store}</b><small>{when(r.first)} · {r.taps === 1 ? "1 tap" : `${r.taps} taps`}{r.product ? ` · ${r.store}` : ""}</small><small>{r.answered ? `Answered${r.expert ? ` by ${r.expert}` : ""}${r.seconds ? `, ${lasted(r.seconds)}` : ""}${r.outcome ? `, ${r.outcome.toLowerCase()}` : ""}` : r.reason}</small></div></li>)}</ul></Block> : null}
    </SidePanel>
  );
}
