"use client";

import { ArrowUpRight } from "lucide-react";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { openPostHogDetail } from "@/app/actions/posthog";
import { Block, Lines, Rank, SidePanel, Ticks } from "@/features/market/side-panel";
import { dayLabel, int, pct, rate, type Period } from "../domain";
import { drillLines, hourLabel, type Count, type Drill, type Look } from "../drill";

type Ask = { title: string; look: Look; say?: string };
const Open = createContext<(a: Ask) => void>(() => {});

/** Holds the panel for the page: every tappable number asks PostHog for its detail when tapped. */
export function DrillHost({ days, period, children }: { days: Period; period: string; children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null), [got, setGot] = useState<{ drill: Drill | null; problem: string | null } | null>(null), turn = useRef(0);
  const [close] = useState(() => () => { turn.current += 1; setAsk(null); setGot(null); });
  const open = (a: Ask) => {
    const mine = ++turn.current;
    setAsk(a); setGot(null);
    openPostHogDetail(a.look, days).catch(() => ({ drill: null, problem: "PostHog did not answer. Try again in a minute." })).then((r) => { if (turn.current === mine) setGot(r); });
  };
  return (
    <Open.Provider value={open}>
      {children}
      {ask ? <SidePanel title={ask.title} sub={ask.look.kind === "day" ? "This day only" : period} close={close} id={`${ask.title}${got ? "" : "…"}`}>{!got ? <Waiting /> : got.drill ? <Detail d={got.drill} ask={ask} /> : <p className="mi-empty">{got.problem}</p>}</SidePanel> : null}
    </Open.Provider>
  );
}

export function Tap({ title, look, say, className = "", label, children }: Ask & { className?: string; label?: string; children: ReactNode }) {
  const open = useContext(Open);
  return <button className={`ph-tap ${className}`} title={label} onClick={() => open({ title, look, say })}>{children}</button>;
}
const Waiting = () => <div className="ph-wait" role="status"><p>Asking PostHog…</p><i /><i /><i /><i /></div>;

const list = (rows: Count[], people: number) => rows.map((r) => ({ name: r.name, n: r.people, note: `${int(r.people)} · ${pct(rate(r.people, people))}` }));
function Detail({ d, ask }: { d: Drill; ask: Ask }) {
  if (!d.people) return <p className="mi-empty">PostHog has nothing for this in these days.</p>;
  const groups: [string, Count[]][] = [["Products", ask.look.kind === "product" ? [] : d.products], ["Stores", d.stores], ["Cities", d.cities], ["Device", d.devices], ["Where they came from", d.sources]];
  return (
    <>
      <div><span className="sp-big">{int(d.people)}</span><p className="sp-say">{d.people === 1 ? "person" : "people"}, {int(d.times)} {d.times === 1 ? "time" : "times"}. {ask.say}</p></div>
      {d.advice ? <p className="sp-do"><b>What to do: </b>{d.advice}</p> : null}
      <Lines lines={drillLines(d)} />
      {d.days.length > 1 ? <Block title="By day"><Ticks items={d.days.map((x) => ({ label: dayLabel(x.name), n: x.people }))} unit="people" /></Block> : null}
      <Block title="By hour, India time"><Ticks items={d.hours.map((x) => ({ label: hourLabel(Number(x.name)), n: x.people }))} unit="people" /></Block>
      {groups.map(([title, rows]) => (rows.length ? <Block key={title} title={title}><Rank bits={list(rows, d.people)} first={5} /></Block> : null))}
      {d.opened.length ? <Block title={ask.look.kind === "product" ? "Other products they opened" : "Products they opened"}><Rank first={6} bits={d.opened.map((p) => ({ name: p.name, n: p.opened, note: `${int(p.opened)} opened · ${int(p.added)} added` }))} /></Block> : null}
      <p className="mi-note">Shares are of the people above. PostHog does not know the store, city or source every time, so lists may not add up to 100%. <a className="mi-link" href={d.link} target="_blank" rel="noreferrer">Check in PostHog<ArrowUpRight size={12} /></a></p>
    </>
  );
}
