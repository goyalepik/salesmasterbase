"use client";

import { ArrowUpRight, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Block, Lines, Rank, SidePanel } from "@/features/market/side-panel";
import { int, pct, rate } from "../domain";
import { SURE, type Reason, type Side, type Why } from "../why";

// The reasons first; the proof, the doubt and the fix open in the side panel.

function Compare({ sides }: { sides: Side[] }) {
  const max = Math.max(0.0001, ...sides.map((s) => rate(s.part, s.whole) ?? 0));
  return <div className="ph-vs">{sides.map((s) => { const r = rate(s.part, s.whole) ?? 0; return <div key={s.label}><span>{s.label}</span><i><i style={{ width: `${(r / max) * 100}%` }} /></i><b>{pct(r)}</b></div>; })}</div>;
}

function Card({ r, open }: { r: Reason; open: () => void }) {
  return (
    <button className="mi-card ph-why" onClick={open}>
      <span className="ph-why-top"><span><strong>{int(r.people)}</strong><small>{r.unit}</small></span><em className={`is-${r.sure}`}>{SURE[r.sure]}</em></span>
      <b className="ph-why-t">{r.title}</b>
      <span className="ph-why-l">{r.line}</span>
      <span className="ph-why-w">{r.what}</span>
      <Compare sides={r.sides.slice(0, 2)} />
      <span className="ph-why-go">Proof and fix<ChevronRight size={13} /></span>
    </button>
  );
}

function Detail({ r }: { r: Reason }) {
  return (
    <>
      <div><span className="sp-big">{int(r.people)}</span><p className="sp-say">{r.unit}. {r.line}</p></div>
      <p className="sp-do"><b>What to do: </b>{r.fix}</p>
      <Block title={r.what}><Compare sides={r.sides} /><p className="mi-note">{r.sides.map((s) => `${s.label}: ${int(s.part)} of ${int(s.whole)}`).join(". ")}.</p></Block>
      <Lines lines={r.more} />
      {r.list ? <Block title={r.list.title}><Rank bits={r.list.rows.map((x) => ({ name: x.name, n: x.people, note: x.note }))} /></Block> : null}
      <Block title={`How sure: ${SURE[r.sure].toLowerCase()}`}><p className="ph-doubt">{r.doubt}</p></Block>
      <p className="mi-note"><a className="mi-link" href={r.link} target="_blank" rel="noreferrer">Check in PostHog<ArrowUpRight size={12} /></a></p>
    </>
  );
}

export function WhyTab({ why, period }: { why: Why; period: string }) {
  const [id, setId] = useState<string | null>(null), [close] = useState(() => () => setId(null));
  const now = why.reasons.find((r) => r.id === id), max = Math.max(1, ...why.stops.map((s) => s.people));
  const groups = [{ key: "stopped", title: "They wanted to buy, and something stopped them" }, { key: "never", title: "They were looking, not ready to buy" }] as const;
  if (!why.reasons.length) return <p className="mi-empty">Not enough people in these days to say why they leave. Try 30 days.</p>;
  return (
    <>
      <div className="mi-grid ph-grid ph-whys">
        <section className="mi-card"><div className="mi-card-head"><div><h2>In short</h2></div></div><div className="mi-card-body"><ol className="mi-calls">{why.short.map((l) => <li key={l}>{l}</li>)}</ol></div></section>
        <section className="mi-card ph-hero"><div className="mi-card-head"><div><h2>Where people who tapped Buy now ended up</h2><p>{int(why.wanted)} people, each counted once at the furthest point they reached.</p></div></div>
          <div className="mi-card-body"><ul className="mi-bars ph-bars ph-ends">{why.stops.map((s) => {
            const inside = <><span className="mi-bars-l">{s.label}</span><span className="mi-bars-t"><i style={{ width: `${(s.people / max) * 100}%`, background: s.label === "Paid" ? "#15803d" : "var(--accent)" }} /></span><b>{int(s.people)} <small>{pct(rate(s.people, why.wanted))}</small></b></>;
            return <li key={s.label}>{s.reason ? <button className="ph-tap" onClick={() => setId(s.reason)}>{inside}</button> : <div className="ph-tap is-still">{inside}</div>}</li>;
          })}</ul></div></section>
        {groups.map((g) => { const rows = why.reasons.filter((r) => r.group === g.key); return rows.length ? <section key={g.key} className="ph-find"><h2 className="ph-group">{g.title}</h2><div className="ph-cards">{rows.map((r) => <Card key={r.id} r={r} open={() => setId(r.id)} />)}</div></section> : null; })}
        {why.not.length ? <section className="mi-card ph-find"><div className="mi-card-head"><div><h2>Checked, and not the reason</h2></div></div><div className="mi-card-body"><dl className="ph-not">{why.not.map((n) => <div key={n.title}><dt>{n.title}</dt><dd>{n.line}</dd></div>)}</dl></div></section> : null}
      </div>
      <p className="mi-note">Tap a reason for the proof, the doubt and the fix. One person can be in more than one reason, so the numbers do not add up. Paid means an online payment on EPIK Live; cash on delivery and orders taken by CDEs are not in it. PostHog shows what people did, not what they thought, so ask a few of them too.</p>
      {now ? <SidePanel title={now.title} sub={period} close={close} id={now.id}><Detail r={now} /></SidePanel> : null}
    </>
  );
}
