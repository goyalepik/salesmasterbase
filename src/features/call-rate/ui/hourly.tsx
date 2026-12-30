"use client";

import { Upload } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { saveRosterAction } from "@/app/actions/call-roster";
import { byHour, count, dayOf, groups, hourName, hourOf, int, percent, reasons, type Booking, type Call, type Request } from "../domain";
import { CAUSES, CAUSE_INFO, FIXABLE, actions, cdeRows, desks, explain, hourCell, type Cause, type HourCell, type Roster } from "../roster";
import { Card, Table } from "./bits";
import { Bars, Save, dayName, slotHour, type Kind } from "./slice";

const LABEL = Object.fromEntries(Object.entries(CAUSES).map(([k, v]) => [v, k])) as Record<string, Cause>;
const none = () => undefined;
const span = (h: number) => `${hourName(h)} to ${hourName(h + 1)}`;
const clock = (m: number) => hourName(Math.floor(m / 60));

const Pair = ({ received, missed, label, open }: { received: number; missed: number; label: string; open: () => void }) => <button className="cr-pair" onClick={open} aria-label={`${label}: ${received} received, ${missed} missed. Open`}>{int(received)}<i>/</i><b className={missed ? "" : "is-none"}>{int(missed)}</b></button>;

/** Calls received and missed in each hour of the day, why each was missed, and what to do about it. */
export function Hourly({ rows: period, answered, bookings, roster, show, openCell }: { rows: Request[]; answered: Call[]; bookings: Booking[]; roster: Roster | null; show: (title: string, rows: Request[], kind?: Kind) => void; openCell: (cell: HourCell) => void }) {
  const [day, setDay] = useState(""), [store, setStore] = useState(""), [note, setNote] = useState<{ ok: boolean; message: string } | null>(null), [busy, start] = useTransition();
  const logged = useMemo(() => Object.keys(roster?.log ?? {}).sort(), [roster]);
  // Before the login log starts nobody knows who was working, so those days are left out.
  const covered = useMemo(() => (logged.length ? period.filter((r) => dayOf(r.first) >= logged[0]) : period), [period, logged]);
  const allDays = useMemo(() => [...new Set(covered.map((r) => dayOf(r.first)))].sort().reverse(), [covered]), picked = allDays.includes(day) ? day : "";
  const stores = useMemo(() => [...new Set(covered.map((r) => r.store))].filter(Boolean).sort(), [covered]), shop = stores.includes(store) ? store : "";
  const why = useMemo(() => (roster ? explain(covered, roster, answered, bookings) : new Map()), [covered, roster, answered, bookings]);
  const rows = useMemo(() => covered.filter((r) => (!picked || dayOf(r.first) === picked) && (!shop || r.store === shop)).map((r) => { const w = why.get(r.id); return w ? { ...r, reason: CAUSES[w.cause as Cause], who: w.who } : r; }), [covered, why, picked, shop]);
  const days = useMemo(() => (picked ? [picked] : allDays), [picked, allDays]);
  const desk = useMemo(() => (roster ? desks(roster, answered) : null), [roster, answered]);
  /** Store → hour → received and missed. */
  const grid = useMemo(() => { const m = new Map<string, Map<number, { received: number; missed: number }>>(); for (const r of rows) { const line = m.get(r.store) ?? new Map(), h = hourOf(r.first), x = line.get(h) ?? { received: 0, missed: 0 }; x.received += 1; if (!r.answered) x.missed += 1; line.set(h, x); m.set(r.store, line); } return m; }, [rows]);
  const people = useMemo(() => (roster ? cdeRows(roster, rows, why, shop ? answered.filter((c) => c.store === shop) : answered, days).filter((c) => c.free || c.away || (!shop && (c.answered || c.noLogin))) : []), [roster, rows, why, answered, days, shop]);
  const todo = useMemo(() => actions(rows, why), [rows, why]);
  const c = count(rows), missed = rows.filter((r) => !r.answered), causes = reasons(rows), max = Math.max(1, ...causes.map((r) => r.n)), ours = missed.filter((r) => FIXABLE.includes(LABEL[r.reason]));
  const hours = byHour(rows).map((s) => ({ hour: Number(s.key), received: s.answered + s.missed, missed: s.missed })).filter((h) => h.received), lines = groups(rows, "store").sort((a, b) => b.requests - a.requests);
  const worst = [...hours].sort((a, b) => b.missed - a.missed)[0], at = (h: number) => rows.filter((r) => hourOf(r.first) === h);
  const upload = (file: File | undefined) => { if (!file) return; const form = new FormData(); form.set("file", file); start(async () => setNote(await saveRosterAction(form))); };
  const send = <label className="cr-save cr-file"><Upload size={13} />{busy ? "Reading…" : roster ? "Update roster" : "Add roster"}<input type="file" accept=".xlsx" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>;

  return (
    <>
      <div className="cr-filters">
        <select value={picked} onChange={(e) => setDay(e.target.value)} aria-label="Day"><option value="">All {allDays.length} days</option>{allDays.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}</select>
        <select value={shop} onChange={(e) => setStore(e.target.value)} aria-label="Store"><option value="">All stores</option>{stores.map((s) => <option key={s}>{s}</option>)}</select>
        {send}
        <span role="status">{note ? note.message : roster ? `Roster: ${roster.cdes.length} CDEs, login log ${logged.length ? `${dayName(logged[0])} to ${dayName(logged.at(-1)!)}` : "not in the file"}` : "Add the CDE roster to see why calls were missed."}</span>
      </div>
      <div className="mi-grid pd-grid">
        <div className="mi-kpis">
          <button className="sp-tile" onClick={() => show("Calls received", rows)}><span>Received</span><b>{int(c.requests)}</b><small>{days.length > 1 ? `about ${int(Math.round(c.requests / days.length))} a day` : `${int(c.taps)} taps`}</small></button>
          <button className="sp-tile" onClick={() => show("Calls missed", missed)}><span><i className="pd-dot is-higher" />Missed</span><b>{int(c.missed)}</b><small>{percent(c.requests ? c.missed / c.requests : null)} of calls received</small></button>
          <button className="sp-tile" disabled={!worst} onClick={() => worst && show(span(worst.hour), at(worst.hour))}><span>Most missed hour</span><b>{worst ? hourName(worst.hour) : "–"}</b><small>{worst ? `${int(worst.missed)} of ${int(worst.received)} missed` : "no calls"}</small></button>
          <button className="sp-tile" disabled={!roster} onClick={() => show("Missed by staffing", ours)}><span>Down to staffing</span><b>{roster ? int(ours.length) : "–"}</b><small>{roster ? `${percent(missed.length ? ours.length / missed.length : null)} of missed calls` : "needs the roster"}</small></button>
        </div>
        <Card title="Received and missed, by hour" sub="India time. Tap an hour." className="pd-hero" end={<span className="cr-key"><i className="pd-dot is-lower" />Answered<i className="pd-dot is-higher" />Missed</span>}><Bars slots={byHour(rows)} name={slotHour} every={3} pick={(k) => show(span(Number(k)), at(Number(k)))} /></Card>
        <Card title="Why calls were missed" sub="Tap a reason for the CDEs, hours and people."><ul className="cr-why">{causes.map((r) => { const info = CAUSE_INFO[LABEL[r.name]]; return <li key={r.name}><button title={roster ? info?.how : undefined} onClick={() => show(r.name, missed.filter((x) => x.reason === r.name))}><span>{r.name}{roster && info ? <em className={info.sure === "Likely" ? "is-likely" : ""}>{info.sure}</em> : null}</span><b>{int(r.n)}</b><i><i style={{ width: `${(r.n / max) * 100}%` }} /></i></button></li>; })}</ul></Card>
      </div>

      {todo.length ? <Card title="What to do" sub="Biggest first. Tap one to see the calls behind it." className="cr-gap"><ul className="cr-todo cr-acts">{todo.map((t) => <li key={t.cause}><button onClick={() => show(CAUSES[t.cause], missed.filter((r) => r.reason === CAUSES[t.cause]))}><b>{int(t.n)}</b><span>{t.todo}<small>{t.where}</small></span></button></li>)}</ul></Card> : null}

      <Card title="Store by hour" sub="Calls received / missed. Tap a cell to see who was on it, breaks, and who was on a call." className="mi-table-card cr-gap cr-grid" end={<Save name={`calls-by-store-and-hour${picked ? `-${picked}` : ""}`} head={["Store", "Hour", "Received", "Missed", ...Object.values(CAUSES)]} rows={() => lines.flatMap((l) => hours.filter((h) => grid.get(l.name)?.has(h.hour)).map((h) => { const x = grid.get(l.name)!.get(h.hour)!, mine = rows.filter((r) => r.store === l.name && hourOf(r.first) === h.hour); return [l.name, span(h.hour), x.received, x.missed, ...(Object.keys(CAUSES) as Cause[]).map((k) => mine.filter((r) => why.get(r.id)?.cause === k).length)]; }))} />}>
        <div className="mi-table-wrap"><table className="mi-table">
          <thead><tr><th scope="col">Store</th>{hours.map((h) => <th key={h.hour} scope="col">{hourName(h.hour)}</th>)}<th scope="col">Total</th></tr></thead>
          <tbody>
            {lines.map((l) => <tr key={l.name}><th scope="row">{l.name}</th>{hours.map((h) => { const x = grid.get(l.name)?.get(h.hour); return <td key={h.hour}>{x ? <Pair {...x} label={`${l.name}, ${span(h.hour)}`} open={() => openCell(hourCell(l.name, h.hour, rows, why, roster, desk, days))} /> : null}</td>; })}<td><Pair received={l.requests} missed={l.missed} label={`${l.name}, all hours`} open={() => show(l.name, rows.filter((r) => r.store === l.name))} /></td></tr>)}
            <tr className="is-total"><th scope="row">Total</th>{hours.map((h) => <td key={h.hour}><Pair received={h.received} missed={h.missed} label={`All stores, ${span(h.hour)}`} open={() => show(span(h.hour), at(h.hour))} /></td>)}<td><Pair received={c.requests} missed={c.missed} label="All stores, all hours" open={() => show("Calls received", rows)} /></td></tr>
          </tbody>
        </table></div>
      </Card>

      {people.length ? <Card title="CDEs" sub="One missed call counts for every CDE who was free for it, so these columns add up to more than the total." className="mi-table-card cr-gap" end={<Save name="cdes-missed-calls" head={["CDE", "Store", "Shift", "Missed while free", "Missed while offline on shift", "Answered", "Days logged in", "Days with no login", "Average break (minutes)", "Planned break (minutes)"]} rows={() => people.map((p) => [p.name, p.store, `${clock(p.shift[0])} to ${clock(p.shift[1])}`, p.free, p.away, p.answered, p.days, p.noLogin, p.usualBreak === null ? "" : Math.round(p.usualBreak), p.plannedBreak || ""])} />}>
        <Table head={["CDE", "Shift", "Missed while free", "Offline on shift", "Days with no login", "Average break", "Answered"]} total={0} more setMore={none}>{people.map((p) => <tr key={p.name} onClick={() => show(`Missed on ${p.name}'s shift`, missed.filter((r) => r.who?.includes(p.name)))}><td><button className="mi-td-name"><span>{p.name}</span><small>{p.store}</small></button></td><td>{clock(p.shift[0])} to {clock(p.shift[1])}</td><td><b>{p.free}</b></td><td>{p.away}</td><td>{p.noLogin}{p.days + p.noLogin ? ` of ${p.days + p.noLogin}` : ""}</td><td>{p.usualBreak === null ? <span className="pd-none">–</span> : <>{Math.round(p.usualBreak)} min{p.plannedBreak ? <small className="cr-plan"> plan {p.plannedBreak}</small> : null}</>}</td><td>{p.answered}</td></tr>)}</Table>
      </Card> : null}

      {roster ? <p className="mi-note"><b>Recorded</b> means the app or the login log says so. <b>Likely</b> means worked out from shifts, planned breaks and who was on a call. The log gives break minutes per day, not break times, so an unplanned break shows as &ldquo;{CAUSES.away}&rdquo;.{logged.length ? ` Login records end ${dayName(logged.at(-1)!)}; later days use the usual shifts and week offs until a new roster is added.` : ""} Answered counts per CDE stop where the Cockpit list stops.</p> : null}
    </>
  );
}
