"use client";

import { ArrowLeft, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./side-panel.css";

// The slide-in panel behind every tappable number on the PostHog, Price Difference and Open call rate pages.

export function SidePanel({ title, sub, close, back, id, children }: { title: string; sub?: string; close: () => void; back?: () => void; /** Changes with the content, so a new view starts at the top. */ id: string; children: ReactNode }) {
  const shut = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    shut.current?.focus(); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); before?.focus?.(); };
  }, [close]);
  return (
    <>
      <div className="mi-scrim is-open sp-scrim" onClick={close} />
      <aside className="mi-ask is-open sp" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mi-ask-head">
          <div className="sp-title">{back ? <button onClick={back} aria-label="Back"><ArrowLeft size={16} /></button> : null}<div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div></div>
          <button ref={shut} onClick={close} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="mi-ask-body sp-body" key={id}>{children}</div>
      </aside>
    </>
  );
}

export const Block = ({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) => <section className="sp-block"><div className="sp-h"><h3>{title}</h3>{end}</div>{children}</section>;
export const Lines = ({ lines }: { lines: string[] }) => (lines.length ? <ul className="sp-lines">{lines.map((l) => <li key={l}>{l}</li>)}</ul> : null);

export type Bit = { name: string; n: number; /** Colours of the bar, left to right. Left out = one plain bar. */ split?: { n: number; tone: string }[]; note?: string };
/** Names with a bar each, biggest first. Tapping one narrows down to it. */
export function Rank({ bits, pick, first = 6 }: { bits: Bit[]; pick?: (name: string) => void; first?: number }) {
  const [more, setMore] = useState(false), max = Math.max(1, ...bits.map((b) => b.n));
  return (
    <>
      <ul className="sp-rank">{bits.slice(0, more ? undefined : first).map((b) => {
        const inside = <><span title={b.name}>{b.name}</span><b>{b.note ?? b.n.toLocaleString("en-IN")}</b><i><i style={{ width: `${(b.n / max) * 100}%` }}>{(b.split ?? [{ n: 1, tone: "var(--accent)" }]).filter((s) => s.n).map((s) => <i key={s.tone} style={{ flexGrow: s.n, background: s.tone }} />)}</i></i></>;
        return <li key={b.name}>{pick ? <button onClick={() => pick(b.name)}>{inside}</button> : <div>{inside}</div>}</li>;
      })}</ul>
      {bits.length > first ? <button className="mi-link sp-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${bits.length}`}</button> : null}
    </>
  );
}

/** Small upright bars for hours or days. */
export function Ticks({ items, unit }: { items: { label: string; n: number }[]; unit: string }) {
  const max = Math.max(1, ...items.map((x) => x.n)), top = items.find((x) => x.n === max);
  if (!items.length) return null;
  return (
    <div className="sp-ticks">
      <div role="img" aria-label={top ? `Most at ${top.label}: ${top.n} ${unit}` : undefined}>{items.map((x) => <span key={x.label} title={`${x.label}: ${x.n.toLocaleString("en-IN")} ${unit}`}><i className={x.n === max ? "is-top" : ""} style={{ height: `${(x.n / max) * 100}%` }} /></span>)}</div>
      <p><span>{items[0].label}</span>{top ? <b>Most: {top.label}, {top.n.toLocaleString("en-IN")}</b> : null}<span>{items[items.length - 1].label}</span></p>
    </div>
  );
}
