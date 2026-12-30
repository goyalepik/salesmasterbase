"use client";

import { useState } from "react";
import { Block, SidePanel } from "@/features/market/side-panel";
import { hourName, int, percent, phoneOf, when } from "../domain";
import { CAUSES, STATES, type Duty, type HourCell, type State } from "../roster";

// What opens when a cell of the store by hour table is tapped: who was on it, breaks, calls going on, and each missed call.

const clock = (m: number) => { const h = hourName(Math.floor(m / 60) % 24); return m % 60 ? h.replace(" ", `:${String(m % 60).padStart(2, "0")} `) : h; };
const ORDER: State[] = ["free", "instant", "booked", "call", "break", "offline", "login", "off"];
const Chip = ({ state, text }: { state: State; text: string }) => <em className={`cr-chip is-${state}`}>{text}</em>;

export function CellPanel({ cell, names, period, showAll, person, close, back }: { cell: HourCell; names: Map<string, string>; period: string; showAll: () => void; person: (phone: string) => void; close: () => void; back?: () => void }) {
  const { missed, duty, rows, days } = cell, n = missed.length, [more, setMore] = useState(false), known = missed.some((m) => m.why);
  const title = `${cell.store}, ${hourName(cell.hour)} to ${hourName(cell.hour + 1)}`, own = duty.filter((d) => d.placed), helpers = duty.filter((d) => !d.placed), desks = [...new Set(own.map((d) => d.category))], planned = duty.filter((d) => d.breaks.length), away = duty.filter((d) => d.states.break);
  const talking = [cell.instant ? `an instant call in ${int(cell.instant)}` : "", cell.booked ? `a booked call in ${int(cell.booked)}` : "", cell.other ? `a call of unknown type in ${int(cell.other)}` : ""].filter(Boolean);
  const unnamed = missed.filter((m) => m.why?.unnamed).length;
  const line = (d: Duty) => <li key={d.name}><div><b>{d.name}</b><small>{clock(d.shift[0])} to {clock(d.shift[1])}{days > 1 ? `, worked ${d.days} of ${days} days` : d.days ? "" : ", did not log in"}</small></div><span>{ORDER.filter((s) => d.states[s]).map((s) => <Chip key={s} state={s} text={n === 1 ? STATES[s] : `${STATES[s]} ${d.states[s]}`} />)}</span></li>;
  return (
    <SidePanel title={title} sub={period} close={close} back={back} id={title}>
      <div>
        <span className="sp-big">{int(rows.length)} / {int(n)}</span>
        <p className="sp-say">{int(rows.length)} received, {int(n)} missed. {percent((rows.length - n) / rows.length)} answered. <button className="mi-link" onClick={showAll}>See all calls</button></p>
      </div>
      {!known && n ? <p className="sp-do">Add the CDE roster on the Hourly tab to see who was on duty.</p> : null}
      {known || duty.length ? <>
        <dl className="cr-qa">
          <div><dt>CDEs allocated</dt><dd><b>{own.length || "None"}</b><span>{own.length ? desks.some(Boolean) ? desks.filter(Boolean).concat(desks.filter((k) => !k)).map((k) => `${k || "All products"} ${own.filter((d) => d.category === k).length}`).join(", ") : "All products of this store" : "The roster has nobody for this store at this hour"}.{helpers.length ? ` ${helpers.length} more from other stores took calls here.` : ""}</span></dd></div>
          <div><dt>Anyone on a planned break?</dt><dd><b>{!n ? (planned.length ? "Yes" : "No") : cell.onBreak ? `Yes, ${int(cell.onBreak)} of ${int(n)}` : planned.length ? "Yes, but no call was missed then" : "No"}</b><span>{n && cell.onBreak ? `${int(cell.onBreak)} missed ${cell.onBreak === 1 ? "call" : "calls"} came while ${away.map((d) => d.name).join(", ")} had a planned break.` : planned.length ? `${planned.map((d) => `${d.name} ${d.breaks.map((b) => `${clock(b.at)} (${b.mins} min)`).join(", ")}`).join("; ")}.` : "No break is planned in this hour."}</span></dd></div>
          {n ? <div><dt>Was everyone on a call?</dt><dd><b>{cell.allBusy ? `Yes, ${int(cell.allBusy)} of ${int(n)}` : "No"}</b><span>{talking.length ? `Of the ${int(n)} missed, a CDE was on ${talking.join(", ")}.` : "No CDE was on another call when these were missed."}{unnamed ? ` In ${int(unnamed)}, the store had a call going on but the CDE's name was not saved.` : ""}</span></dd></div> : null}
        </dl>
        {duty.length ? <Block title={n ? "What each CDE was doing when a call was missed" : "CDEs for this hour"}>
          {desks.map((k) => <div key={k} className="cr-duty">{k || desks.length > 1 ? <h4>{k || "All products"}</h4> : null}<ul>{own.filter((d) => d.category === k).map(line)}</ul></div>)}
          {helpers.length ? <div className="cr-duty"><h4>From other stores, took calls here within a week</h4><ul>{helpers.map(line)}</ul></div> : null}
        </Block> : null}
      </> : null}
      {n ? <Block title={n === 1 ? "The missed call" : `${int(n)} missed calls`}>
        <ul className="cr-log">{missed.slice(0, more ? undefined : 12).map(({ r, why }) => (
          <li key={r.id}><i className="is-higher" /><button onClick={() => person(r.phone)}><b>{r.product || r.store}</b><small>{when(r.missedAt ?? r.first)} · {names.get(r.phone) ?? phoneOf(r.phone)}</small><small className="cr-because">{why ? CAUSES[why.cause] : r.reason}</small>{why?.team.length ? <span className="cr-chips">{why.team.map((t) => <Chip key={t.name} state={t.state} text={`${t.name}: ${STATES[t.state].toLowerCase()}`} />)}</span> : null}</button></li>
        ))}</ul>
        {n > 12 ? <button className="mi-link sp-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${int(n)}`}</button> : null}
      </Block> : null}
      {known ? <p className="mi-note">Breaks are the planned ones: real break times are not saved. CDE names on calls stop where the Cockpit list stops.</p> : null}
    </SidePanel>
  );
}
