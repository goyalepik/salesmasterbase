"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { MAP_H, MAP_W, STATES, project, type MapState } from "../india-map";
import {
  METRICS, aov, classOf, count, fitBox, fmt, lakhs, niceBreaks, pct, rupees, standouts, stateKey, valueOf,
  type CityRow, type GeoSnapshot, type Matrix, type Measures, type Metric, type StateRow, type ZoneRow,
} from "../domain";

// One hue, light to dark (Swiss red). Empty states stay a quiet paper grey.
const RAMP = ["#fbe3de", "#f6bfb3", "#ef9483", "#e66652", "#d93a26", "#b42212", "#7a1309"];
const EMPTY = "#e7e5df";
const INK = "#111111";
const TIER_COLORS = ["#111111", "#d93a26", "#f2a493"];

type Tab = "map" | "mix" | "buy";
type Sel = { kind: "state"; name: string } | { kind: "city"; name: string; state: string } | null;
type Tip = { title: string; lines: [string, string][]; foot?: string } | null;

const rampColor = (ci: number, n: number) => (ci < 0 ? EMPTY : RAMP[Math.round((ci * (RAMP.length - 1)) / Math.max(1, n))]);

function legendLabel(v: number, metric: Metric): string {
  if (metric === "nmv") return v >= 100 ? `${v / 100} Cr` : v >= 1 ? `${v} L` : `${Math.round(v * 100)}K`;
  if (metric === "aov") return v >= 1e5 ? `${v / 1e5} L` : `${v / 1e3}K`;
  return String(v);
}

function useCount(target: number, ms = 900): number {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const cur = a + (target - a) * (1 - Math.pow(1 - p, 3));
      from.current = cur;
      setV(cur);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const cityId = (c: { name: string; state: string }) => `${c.name}|${c.state}`;
// Rounded so the server and the browser write the same numbers.
const q = (n: number) => Math.round(n * 100) / 100;

export function GeoApp({ snap }: { snap: GeoSnapshot }) {
  const [tab, setTab] = useState<Tab>("map");
  const [metric, setMetric] = useState<Metric>("nmv");
  const [sel, setSel] = useState<Sel>(null);
  const [hoverState, setHoverState] = useState<string | null>(null);
  const [hoverCity, setHoverCity] = useState<string | null>(null);

  const byState = useMemo(() => new Map(snap.states.map((s) => [stateKey(s.name), s])), [snap.states]);
  const cities = useMemo(() => snap.cities.filter((c) => c.lat && c.lon), [snap.cities]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSel((s) => (s?.kind === "city" ? { kind: "state", name: s.state } : null));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openCity = useCallback((c: CityRow) => { setSel({ kind: "city", name: c.name, state: c.state }); setTab("map"); }, []);
  const openState = useCallback((name: string) => { setSel({ kind: "state", name }); setTab("map"); }, []);

  const mapNoun = snap.noAddress?.orders ? `${snap.noAddress.orders} orders (${lakhs(snap.noAddress.nmv)}) have no delivery address and are not on the map.` : "";

  return (
    <div className="geo">
      <header className="geo-top">
        <div className="geo-brand">
          <Link href="/" className="geo-home" aria-label="EPIK home">EPIK</Link>
          <span className="geo-title">Sales Map</span>
          <span className="geo-month">{snap.month}</span>
        </div>
        <nav className="geo-tabs" aria-label="Views">
          {([["map", "Map"], ["mix", "What sells where"], ["buy", "How they buy"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        <div className={`geo-seg ${tab === "map" ? "" : "is-off"}`} role="group" aria-label="Measure">
          {METRICS.map((m) => (
            <button key={m.id} className={metric === m.id ? "is-on" : ""} onClick={() => setMetric(m.id)} title={m.long}>{m.label}</button>
          ))}
        </div>
      </header>

      {tab === "map" ? (
        <main className="geo-main" key="map">
          <IndiaPanel snap={snap} metric={metric} sel={sel} hover={hoverState} onHover={setHoverState} onOpen={openState} />
          <MapView
            snap={snap} cities={cities} byState={byState} metric={metric} sel={sel} setSel={setSel}
            hoverState={hoverState} setHoverState={setHoverState} hoverCity={hoverCity} setHoverCity={setHoverCity}
          />
          <aside className="geo-side geo-right">
            {sel ? (
              <Detail key={sel.kind + sel.name} snap={snap} metric={metric} sel={sel} setSel={setSel} onCity={openCity} hoverCity={hoverCity} setHoverCity={setHoverCity} />
            ) : (
              <Overview snap={snap} metric={metric} onCity={openCity} hoverCity={hoverCity} setHoverCity={setHoverCity} />
            )}
          </aside>
        </main>
      ) : tab === "mix" ? (
        <MixView key="mix" snap={snap} onCity={openCity} />
      ) : (
        <BuyView key="buy" snap={snap} />
      )}

      <footer className="geo-foot">
        <span>{snap.month} · {snap.source} · dashboard basis (every line with a payment status, refunds included) · values incl. GST</span>
        <span>{mapNoun} Map outlines: india-maps-data (official borders).</span>
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- left column */

function IndiaPanel({ snap, metric, sel, hover, onHover, onOpen }: {
  snap: GeoSnapshot; metric: Metric; sel: Sel; hover: string | null; onHover: (s: string | null) => void; onOpen: (s: string) => void;
}) {
  const total = valueOf(snap.totals, metric);
  const shown = useCount(total);
  const zones = snap.zones.filter((z) => z.orders > 0);
  const zoneTotal = metric === "aov" ? 0 : zones.reduce((a, z) => a + valueOf(z, metric), 0);
  const states = [...snap.states].sort((a, b) => valueOf(b, metric) - valueOf(a, metric));
  const max = Math.max(...states.map((s) => valueOf(s, metric)), 1);
  const selState = sel?.kind === "state" ? sel.name : sel?.kind === "city" ? sel.state : null;
  const label = METRICS.find((m) => m.id === metric)!.long;

  return (
    <aside className="geo-side geo-left">
      <div className="geo-hero">
        <p className="geo-eyebrow">{label}</p>
        <p className="geo-big">{fmt(shown, metric)}</p>
        <p className="geo-sub">
          {count(snap.totals.orders)} orders · {count(snap.totals.customers)} customers · {count(snap.totals.units)} units
          <br />{snap.states.length} states · {snap.cities.length} cities · discount {lakhs(snap.totals.discount)} ({pct(snap.totals.discount, snap.totals.gmv, 1)} of GMV)
        </p>
      </div>

      <section className="geo-block">
        <h3>Bengaluru and the rest</h3>
        {metric === "aov" ? (
          <div className="geo-pairs">
            {zones.map((z) => <div key={z.name}><span>{z.name.replace(" (BLR)", "")}</span><b>{rupees(aov(z))}</b></div>)}
          </div>
        ) : (
          <>
            <div className="geo-stack">
              {zones.map((z, i) => (
                <i key={z.name} title={`${z.name}: ${fmt(valueOf(z, metric), metric)}`} style={{ width: `${(valueOf(z, metric) / (zoneTotal || 1)) * 100}%`, background: i === 0 ? INK : i === 1 ? "#d93a26" : "#c9c6bd" }} />
              ))}
            </div>
            <div className="geo-stack-keys">
              {zones.map((z, i) => (
                <div key={z.name}>
                  <span className="dot" style={{ background: i === 0 ? INK : i === 1 ? "#d93a26" : "#c9c6bd" }} />
                  <span>{z.name.replace(" (BLR)", "")}</span>
                  <b>{pct(valueOf(z, metric), zoneTotal)}</b>
                  <em>{fmt(valueOf(z, metric), metric)}</em>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="geo-block">
        <h3>City tier</h3>
        <TierBars tiers={snap.tiers} metric={metric} />
      </section>

      <section className="geo-block geo-grow">
        <h3>States <span>{states.length}, by {METRICS.find((m) => m.id === metric)!.label}</span></h3>
        <ol className="geo-rank" onMouseLeave={() => onHover(null)}>
          {states.map((s, i) => (
            <li key={s.name} className={`${selState === s.name ? "is-sel" : ""} ${hover === s.name ? "is-hover" : ""}`}>
              <button onMouseEnter={() => onHover(s.name)} onFocus={() => onHover(s.name)} onClick={() => onOpen(s.name)}>
                <span className="n">{i + 1}</span>
                <span className="name">{s.name}</span>
                <span className="bar"><i style={{ width: `${(valueOf(s, metric) / max) * 100}%` }} /></span>
                <b>{fmt(valueOf(s, metric), metric)}</b>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}

function TierBars({ tiers, metric }: { tiers: GeoSnapshot["tiers"]; metric: Metric }) {
  const total = tiers.reduce((a, t) => a + valueOf(t, metric), 0);
  const max = Math.max(...tiers.map((t) => valueOf(t, metric)), 1);
  return (
    <div className="geo-tiers">
      {tiers.map((t, i) => (
        <div key={t.name} className="geo-tier">
          <span>{t.name.replace(" (metros)", "")}<em>{i === 0 ? "8 metros" : i === 1 ? "other big cities" : "towns"}</em></span>
          <span className="bar"><i style={{ width: `${(valueOf(t, metric) / max) * 100}%`, background: TIER_COLORS[i] }} /></span>
          <b>{fmt(valueOf(t, metric), metric)}</b>
          <small>{metric === "aov" ? `${t.orders} orders` : pct(valueOf(t, metric), total)}</small>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- the map */

type MapProps = {
  snap: GeoSnapshot; cities: CityRow[]; byState: Map<string, StateRow>; metric: Metric; sel: Sel; setSel: (s: Sel) => void;
  hoverState: string | null; setHoverState: (s: string | null) => void; hoverCity: string | null; setHoverCity: (s: string | null) => void;
};

function MapView({ snap, cities, byState, metric, sel, setSel, hoverState, setHoverState, hoverCity, setHoverCity }: MapProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip>(null);
  const [layer, setLayer] = useState<"both" | "states" | "cities">("both");

  const rows = useMemo(() => STATES.map((ms) => ({ ms, row: byState.get(stateKey(ms.name)) ?? null })), [byState]);
  const breaks = useMemo(() => niceBreaks(snap.states.map((s) => valueOf(s, metric)), 6), [snap.states, metric]);
  const stateRank = useMemo(() => {
    const sorted = [...snap.states].sort((a, b) => valueOf(b, metric) - valueOf(a, metric));
    return new Map(sorted.map((s, i) => [s.name, i]));
  }, [snap.states, metric]);

  const focusState = sel?.kind === "state" ? sel.name : sel?.kind === "city" ? sel.state : null;
  const focusMap = focusState ? STATES.find((m) => stateKey(m.name) === stateKey(focusState)) ?? null : null;
  const z = focusMap ? fitBox(focusMap.box, MAP_W, MAP_H) : { k: 1, tx: 0, ty: 0 };

  const placed = useMemo(() => cities.map((c) => ({ c, p: project(c.lon, c.lat) })), [cities]);
  const maxCity = Math.max(...cities.map((c) => valueOf(c, metric)), 1);
  const inFocus = focusState ? cities.filter((c) => c.state === focusState) : [];
  const maxFocus = Math.max(...inFocus.map((c) => valueOf(c, metric)), 1);
  const baseR = (v: number) => 2.6 + Math.sqrt(Math.max(0, v) / maxCity) * 50;
  const focusR = (v: number) => 4 + Math.sqrt(Math.max(0, v) / maxFocus) * 34;

  // Which cities get a name: biggest first, skipping any label that would overlap one already placed.
  const labels = useMemo(() => {
    const pool = (focusState ? placed.filter((x) => x.c.state === focusState) : placed)
      .slice().sort((a, b) => valueOf(b.c, metric) - valueOf(a.c, metric)).slice(0, focusState ? 10 : 7);
    const boxes: [number, number, number, number][] = [];
    const out = new Set<string>();
    for (const { c, p } of pool) {
      const x = p[0] * z.k + z.tx, y = p[1] * z.k + z.ty;
      const r = focusState ? focusR(valueOf(c, metric)) : baseR(valueOf(c, metric));
      const w = c.name.length * 11 + 70, h = 44;
      const b: [number, number, number, number] = [x + r + 4, y - h / 2, x + r + 4 + w, y + h / 2];
      if (b[2] > MAP_W + 40 || boxes.some((o) => !(b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]))) continue;
      boxes.push(b);
      out.add(cityId(c));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, focusState, metric, z.k, z.tx, z.ty]);

  const moveTip = useCallback((e: React.MouseEvent) => {
    const el = tipRef.current, box = wrap.current?.getBoundingClientRect();
    if (!el || !box) return;
    const x = e.clientX - box.left, y = e.clientY - box.top;
    const flip = x > box.width - 240;
    el.style.transform = `translate(${flip ? x - 16 - el.offsetWidth : x + 16}px, ${Math.max(8, y - 20)}px)`;
  }, []);

  const stateTip = (ms: MapState, row: StateRow | null): Tip => {
    if (!row) return { title: ms.name, lines: [["Sales", "None this month"]] };
    const rank = (stateRank.get(row.name) ?? 0) + 1;
    return {
      title: row.name,
      lines: [
        ["NMV", `${lakhs(row.nmv)} · ${pct(row.nmv, snap.totals.nmv, 1)}`],
        ["Orders", `${count(row.orders)} · ${count(row.customers)} customers`],
        ["AOV", rupees(aov(row))],
        ["Cities", String(row.cities)],
      ],
      foot: `#${rank} of ${snap.states.length} by ${METRICS.find((m) => m.id === metric)!.label} · click to open`,
    };
  };
  const cityTip = (c: CityRow): Tip => ({
    title: c.name,
    lines: [
      ["State", `${c.state} · ${c.tier}`],
      ["NMV", `${lakhs(c.nmv)} · ${pct(c.nmv, snap.totals.nmv, 1)}`],
      ["Orders", `${count(c.orders)} · ${count(c.customers)} customers`],
      ["AOV", rupees(aov(c))],
    ],
    foot: "click to open",
  });

  const showStates = layer !== "cities";
  const showCities = layer !== "states";
  const hoverMs = hoverState ? STATES.find((m) => stateKey(m.name) === stateKey(hoverState)) : null;
  const selCity = sel?.kind === "city" ? sel : null;

  return (
    <section className={`geo-map ${focusState ? "is-zoomed" : ""}`} ref={wrap} onMouseMove={moveTip} onMouseLeave={() => { setTip(null); setHoverState(null); setHoverCity(null); }}>
      <div className="geo-map-head">
        {focusState ? (
          <>
            <button className="geo-back" onClick={() => setSel(null)}>← All India</button>
            <h2 className="geo-map-title" key={focusState}>{focusState}</h2>
          </>
        ) : (
          <h2 className="geo-map-title is-india">India<span>{METRICS.find((m) => m.id === metric)!.label} by state{showCities ? ", circles by city" : ""}</span></h2>
        )}
      </div>

      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Map of India by ${metric}`} onClick={() => sel && setSel(sel.kind === "city" ? { kind: "state", name: sel.state } : null)}>
        <g className="geo-zoom" style={{ transform: `translate(${q(z.tx)}px, ${q(z.ty)}px) scale(${q(z.k)})` }}>
          {rows.map(({ ms, row }) => {
            const v = row ? valueOf(row, metric) : 0;
            const ci = classOf(v, breaks);
            const dim = focusState && stateKey(ms.name) !== stateKey(focusState);
            const rank = row ? stateRank.get(row.name) ?? 30 : 30;
            return (
              <path
                key={ms.name}
                d={ms.d}
                className={`geo-st ${dim ? "is-dim" : ""}`}
                style={{ fill: showStates ? rampColor(ci, breaks.length) : EMPTY, animationDelay: `${120 + rank * 35}ms` } as CSSProperties}
                vectorEffect="non-scaling-stroke"
                onMouseEnter={() => { setHoverState(row?.name ?? ms.name); setHoverCity(null); setTip(stateTip(ms, row)); }}
                onClick={(e) => { e.stopPropagation(); setSel({ kind: "state", name: row?.name ?? ms.name }); }}
              />
            );
          })}
          {hoverMs ? <path d={hoverMs.d} className="geo-st-hover" vectorEffect="non-scaling-stroke" /> : null}
          {focusMap ? <path d={focusMap.d} className="geo-st-focus" vectorEffect="non-scaling-stroke" /> : null}
        </g>

        {showCities ? (
          <g className="geo-dots">
            {placed.map(({ c, p }, i) => {
              const id = cityId(c);
              const v = valueOf(c, metric);
              const hidden = focusState ? c.state !== focusState : false;
              const r = baseR(v);
              const s = focusState && !hidden ? focusR(v) / r : 1;
              const x = p[0] * z.k + z.tx, y = p[1] * z.k + z.ty;
              const isSel = selCity && cityId(selCity) === id;
              const isHover = hoverCity === id;
              return (
                <g key={id} className={`geo-city ${hidden ? "is-hidden" : ""} ${isSel ? "is-sel" : ""} ${isHover ? "is-hover" : ""}`} style={{ transform: `translate(${q(x)}px, ${q(y)}px) scale(${q(s)})` }}>
                  {isSel ? <circle className="geo-pulse" r={q(r + 6 / s)} /> : null}
                  <circle
                    className="geo-dot"
                    r={q(r)}
                    style={{ animationDelay: `${500 + Math.min(i, 60) * 12}ms` }}
                    onMouseEnter={(e) => { e.stopPropagation(); setHoverCity(id); setHoverState(null); setTip(cityTip(c)); }}
                    onMouseLeave={() => setHoverCity(null)}
                    onClick={(e) => { e.stopPropagation(); setSel({ kind: "city", name: c.name, state: c.state }); }}
                  />
                </g>
              );
            })}
            {placed.filter(({ c }) => labels.has(cityId(c))).map(({ c, p }) => {
              const v = valueOf(c, metric);
              const r = focusState ? focusR(v) : baseR(v);
              const x = p[0] * z.k + z.tx, y = p[1] * z.k + z.ty;
              return (
                <g key={`l-${cityId(c)}`} className="geo-label" style={{ transform: `translate(${q(x + r + 6)}px, ${q(y)}px)` }}>
                  <text y={-3}>{c.name}</text>
                  <text y={19} className="v">{fmt(v, metric)}</text>
                </g>
              );
            })}
          </g>
        ) : null}
      </svg>

      <div className="geo-legend">
        <div className="geo-legend-scale">
          <span className="sw" style={{ background: EMPTY }} title="No sales" />
          {[0, ...breaks].map((b, i) => (
            <span key={i} className="sw" style={{ background: rampColor(i, breaks.length) }} title={i === 0 ? `Under ${legendLabel(breaks[0], metric)}` : `${legendLabel(b, metric)} and up`} />
          ))}
        </div>
        <div className="geo-legend-ticks">
          <span>None</span>
          {breaks.map((b) => <span key={b}>{legendLabel(b, metric)}</span>)}
        </div>
      </div>

      <div className="geo-layers" role="group" aria-label="Layers">
        {(["both", "states", "cities"] as const).map((l) => (
          <button key={l} className={layer === l ? "is-on" : ""} onClick={(e) => { e.stopPropagation(); setLayer(l); }}>{l === "both" ? "States + cities" : l === "states" ? "States" : "Cities"}</button>
        ))}
      </div>

      <div className={`geo-tip ${tip ? "is-on" : ""}`} ref={tipRef} aria-hidden>
        {tip ? (
          <>
            <b>{tip.title}</b>
            <dl>{tip.lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {tip.foot ? <small>{tip.foot}</small> : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- right column */

function CityList({ list, metric, onCity, hoverCity, setHoverCity, limit }: {
  list: CityRow[]; metric: Metric; onCity: (c: CityRow) => void; hoverCity: string | null; setHoverCity: (s: string | null) => void; limit?: number;
}) {
  const sorted = [...list].sort((a, b) => valueOf(b, metric) - valueOf(a, metric)).slice(0, limit ?? list.length);
  const max = Math.max(...sorted.map((c) => valueOf(c, metric)), 1);
  return (
    <ol className="geo-rank is-cities" onMouseLeave={() => setHoverCity(null)}>
      {sorted.map((c, i) => (
        <li key={cityId(c)} className={hoverCity === cityId(c) ? "is-hover" : ""}>
          <button onMouseEnter={() => setHoverCity(cityId(c))} onClick={() => onCity(c)}>
            <span className="n">{i + 1}</span>
            <span className="name">{c.name}<em>{c.state}</em></span>
            <span className="bar"><i style={{ width: `${(valueOf(c, metric) / max) * 100}%` }} /></span>
            <b>{fmt(valueOf(c, metric), metric)}</b>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Overview({ snap, metric, onCity, hoverCity, setHoverCity }: { snap: GeoSnapshot; metric: Metric; onCity: (c: CityRow) => void; hoverCity: string | null; setHoverCity: (s: string | null) => void }) {
  const notes = useMemo(() => standouts(snap), [snap]);
  return (
    <div className="geo-pane">
      <section className="geo-block geo-grow">
        <h3>Top cities <span>of {snap.cities.length}</span></h3>
        <CityList list={snap.cities} metric={metric} onCity={onCity} hoverCity={hoverCity} setHoverCity={setHoverCity} limit={12} />
      </section>
      <section className="geo-block">
        <h3>What stands out</h3>
        <ul className="geo-notes">
          {notes.slice(0, 4).map((n, i) => (
            <li key={n.title} style={{ animationDelay: `${300 + i * 90}ms` }}><b>{n.title}</b><span>{n.body}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Kpis({ m, totalNmv, extra }: { m: Measures; totalNmv: number; extra?: ReactNode }) {
  const disc = m.gmv ? (m.gmv - m.nmv) / m.gmv : 0;
  return (
    <div className="geo-kpis">
      <div className="is-lead"><span>NMV</span><b>{lakhs(m.nmv)}</b><em>{pct(m.nmv, totalNmv, 1)} of India</em></div>
      <div><span>GMV</span><b>{lakhs(m.gmv)}</b></div>
      <div><span>Orders</span><b>{count(m.orders)}</b></div>
      <div><span>Customers</span><b>{count(m.customers)}</b></div>
      <div><span>Units</span><b>{count(m.units)}</b></div>
      <div><span>AOV</span><b>{rupees(aov(m))}</b></div>
      <div><span>Discount</span><b>{(disc * 100).toFixed(1)}%</b></div>
      {extra}
    </div>
  );
}

function MixBars({ columns, values, color }: { columns: string[]; values: number[]; color: string }) {
  const rows = columns.map((c, i) => ({ c, v: values[i] ?? 0 })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
  const sum = rows.reduce((a, r) => a + r.v, 0);
  const max = Math.max(...rows.map((r) => r.v), 1e-9);
  if (!rows.length) return <p className="geo-quiet">Nothing sold here.</p>;
  return (
    <div className="geo-mix">
      {rows.map((r) => (
        <div key={r.c}>
          <span>{r.c}</span>
          <span className="bar"><i style={{ width: `${(r.v / max) * 100}%`, background: color }} /></span>
          <b>{lakhs(r.v)}</b>
          <small>{pct(r.v, sum)}</small>
        </div>
      ))}
    </div>
  );
}

function Detail({ snap, metric, sel, setSel, onCity, hoverCity, setHoverCity }: {
  snap: GeoSnapshot; metric: Metric; sel: NonNullable<Sel>; setSel: (s: Sel) => void; onCity: (c: CityRow) => void; hoverCity: string | null; setHoverCity: (s: string | null) => void;
}) {
  if (sel.kind === "state") {
    const row = snap.states.find((s) => s.name === sel.name);
    const list = snap.cities.filter((c) => c.state === sel.name);
    const rank = [...snap.states].sort((a, b) => b.nmv - a.nmv).findIndex((s) => s.name === sel.name) + 1;
    return (
      <div className="geo-pane geo-detail">
        <div className="geo-crumbs"><button onClick={() => setSel(null)}>← All India</button></div>
        <h2 className="geo-d-title">{sel.name}</h2>
        {row ? (
          <>
            <p className="geo-d-sub">#{rank} of {snap.states.length} states by NMV · {list.length} {list.length === 1 ? "city" : "cities"}</p>
            <Kpis m={row} totalNmv={snap.totals.nmv} />
            <section className="geo-block">
              <h3>NMV by city tier</h3>
              <div className="geo-stack">
                {row.tierNmv.map((v, i) => <i key={i} style={{ width: `${(v / (row.tierNmv.reduce((a, b) => a + b, 0) || 1)) * 100}%`, background: TIER_COLORS[i] }} />)}
              </div>
              <div className="geo-stack-keys">
                {row.tierNmv.map((v, i) => v > 0 ? (
                  <div key={i}><span className="dot" style={{ background: TIER_COLORS[i] }} /><span>Tier {i + 1}</span><b>{pct(v, row.nmv)}</b><em>{lakhs(v)}</em></div>
                ) : null)}
              </div>
            </section>
            <section className="geo-block geo-grow">
              <h3>Cities <span>tap one to open it</span></h3>
              <CityList list={list} metric={metric} onCity={onCity} hoverCity={hoverCity} setHoverCity={setHoverCity} />
            </section>
          </>
        ) : <p className="geo-quiet">No sales from {sel.name} in {snap.month}.</p>}
      </div>
    );
  }

  const c = snap.cities.find((x) => x.name === sel.name && x.state === sel.state);
  if (!c) return null;
  const rank = [...snap.cities].sort((a, b) => b.nmv - a.nmv).findIndex((x) => x === c) + 1;
  const cat = snap.cityCategoryNmv.rows.find((r) => r.city === c.name);
  const brand = snap.cityBrandNmv.rows.find((r) => r.city === c.name);
  const stateRow = snap.states.find((s) => s.name === c.state);
  return (
    <div className="geo-pane geo-detail">
      <div className="geo-crumbs">
        <button onClick={() => setSel(null)}>All India</button>
        <span>/</span>
        <button onClick={() => setSel({ kind: "state", name: c.state })}>{c.state}</button>
      </div>
      <h2 className="geo-d-title">{c.name}</h2>
      <p className="geo-d-sub">{c.tier} · #{rank} of {snap.cities.length} cities by NMV{stateRow ? ` · ${pct(c.nmv, stateRow.nmv)} of ${c.state}` : ""}</p>
      <Kpis m={c} totalNmv={snap.totals.nmv} />
      {cat ? (
        <div className="geo-split">
          <section className="geo-block">
            <h3>What they buy</h3>
            <MixBars columns={snap.cityCategoryNmv.columns} values={cat.values} color="#d93a26" />
          </section>
          {brand ? (
            <section className="geo-block">
              <h3>Brands</h3>
              <MixBars columns={snap.cityBrandNmv.columns} values={brand.values} color={INK} />
            </section>
          ) : null}
        </div>
      ) : (
        <p className="geo-quiet">The workbook splits products and brands for the top {snap.cityCategoryNmv.rows.filter((r) => !/other|no address/i.test(r.city)).length} cities only. {c.name} sits in &ldquo;All other cities&rdquo;; see What sells where.</p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- What sells where */

function Butterfly({ rows, left, right, format }: { rows: { name: string; l: number; r: number }[]; left: string; right: string; format: (v: number) => string }) {
  const max = Math.max(...rows.map((x) => Math.max(x.l, x.r)), 1e-9);
  return (
    <div className="geo-fly">
      <div className="geo-fly-head"><span>{left}</span><span /><span>{right}</span></div>
      {rows.map((x, i) => (
        <div key={x.name} className="geo-fly-row" style={{ animationDelay: `${i * 30}ms` }}>
          <span className="l"><b>{x.l ? format(x.l) : ""}</b><i style={{ width: `${(x.l / max) * 100}%` }} /></span>
          <span className="name" title={x.name}>{x.name}</span>
          <span className="r"><i style={{ width: `${(x.r / max) * 100}%` }} /><b>{x.r ? format(x.r) : ""}</b></span>
        </div>
      ))}
    </div>
  );
}

function zoneRows(list: ZoneRow[], key: "nmv" | "orders", limit = 99) {
  return list
    .map((z) => ({ name: z.name, l: z.blr[key], r: z.out[key], t: z.total[key] }))
    .filter((z) => z.l + z.r > 0)
    .sort((a, b) => b.t - a.t)
    .slice(0, limit);
}

function MixView({ snap, onCity }: { snap: GeoSnapshot; onCity: (c: CityRow) => void }) {
  const [what, setWhat] = useState<"category" | "brand">("category");
  const [mode, setMode] = useState<"value" | "share" | "orders">("value");
  const [cell, setCell] = useState<{ r: number; c: number } | null>(null);
  const useMode = what === "brand" && mode === "orders" ? "value" : mode;
  const m: Matrix = what === "category" ? (useMode === "orders" ? snap.cityCategoryOrders : snap.cityCategoryNmv) : snap.cityBrandNmv;
  const rows = m.rows.filter((r) => !/no address/i.test(r.city));
  const sums = rows.map((r) => r.values.reduce((a, b) => a + b, 0));
  const cellVal = (ri: number, ci: number) => (useMode === "share" ? (sums[ri] ? rows[ri].values[ci] / sums[ri] : 0) : rows[ri].values[ci]);
  const all: number[] = [];
  rows.forEach((r, ri) => r.values.forEach((_, ci) => { if (!/other/i.test(r.city)) all.push(cellVal(ri, ci)); }));
  const breaks = niceBreaks(all, 6);
  const show = (v: number) => (v <= 0 ? "" : useMode === "share" ? `${Math.round(v * 100)}%` : useMode === "orders" ? String(v) : v >= 10 ? v.toFixed(0) : v < 0.05 ? "<0.1" : v.toFixed(1));
  const colTotals = m.columns.map((_, ci) => rows.reduce((a, r) => a + (r.values[ci] ?? 0), 0));
  const readout = cell
    ? (() => {
        const r = rows[cell.r], col = m.columns[cell.c], v = r.values[cell.c];
        const unit = useMode === "orders" ? `${v} orders` : lakhs(v);
        return `${r.city} · ${col}: ${unit}, ${pct(v, sums[cell.r])} of ${r.city}${/other/i.test(r.city) ? "" : "'s"} total, ${pct(v, colTotals[cell.c])} of all ${col.toLowerCase()}`;
      })()
    : `Each row is a city, each column a ${what}. Darker means more. Hover a square to read it, tap a city to open it on the map.`;

  const fly = what === "category" ? zoneRows(snap.categories, "nmv") : zoneRows(snap.brands, "nmv", 16);
  const blrShare = fly.reduce((a, x) => a + x.l, 0);
  const outShare = fly.reduce((a, x) => a + x.r, 0);

  return (
    <main className="geo-main is-two">
      <section className="geo-card geo-heat-card">
        <div className="geo-card-head">
          <div>
            <h2>What sells where</h2>
            <p>Top {rows.length - 1} cities and the rest, {useMode === "orders" ? "orders" : useMode === "share" ? "share of each city's NMV" : "NMV in ₹ lakhs"}</p>
          </div>
          <div className="geo-ctrls">
            <div className="geo-seg is-small">
              <button className={what === "category" ? "is-on" : ""} onClick={() => setWhat("category")}>Category</button>
              <button className={what === "brand" ? "is-on" : ""} onClick={() => setWhat("brand")}>Brand</button>
            </div>
            <div className="geo-seg is-small">
              <button className={useMode === "value" ? "is-on" : ""} onClick={() => setMode("value")}>₹ value</button>
              <button className={useMode === "share" ? "is-on" : ""} onClick={() => setMode("share")}>Share of city</button>
              {what === "category" ? <button className={useMode === "orders" ? "is-on" : ""} onClick={() => setMode("orders")}>Orders</button> : null}
            </div>
          </div>
        </div>
        <p className="geo-readout">{readout}</p>
        <div className="geo-heat" style={{ "--cols": m.columns.length } as CSSProperties} onMouseLeave={() => setCell(null)}>
          <div className="geo-heat-row is-head">
            <span />
            {m.columns.map((c, ci) => <span key={c} className={cell?.c === ci ? "is-on" : ""}>{c}</span>)}
            <span className="tot">Total</span>
          </div>
          {rows.map((r, ri) => {
            const city = snap.cities.find((c) => c.name === r.city);
            const other = /other/i.test(r.city);
            return (
              <div key={r.city} className={`geo-heat-row ${other ? "is-other" : ""} ${cell?.r === ri ? "is-on" : ""}`}>
                {city ? <button className="city" onClick={() => onCity(city)} title={`Open ${r.city} on the map`}>{r.city}</button> : <span className="city">{r.city}</span>}
                {r.values.map((_, ci) => {
                  const v = cellVal(ri, ci);
                  const k = other ? -1 : classOf(v, breaks);
                  return (
                    <span
                      key={ci}
                      className={`cell ${k >= 4 ? "is-dark" : ""} ${v <= 0 ? "is-zero" : ""}`}
                      style={{ background: other ? (v > 0 ? "#efede8" : undefined) : v > 0 ? rampColor(k, breaks.length) : undefined, animationDelay: `${ri * 25 + ci * 12}ms` }}
                      onMouseEnter={() => setCell({ r: ri, c: ci })}
                    >{show(v)}</span>
                  );
                })}
                <span className="tot">{useMode === "orders" ? sums[ri] : lakhs(sums[ri])}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="geo-card">
        <div className="geo-card-head">
          <div>
            <h2>Bengaluru vs outstation</h2>
            <p>NMV by {what}, {pct(outShare, blrShare + outShare)} outstation</p>
          </div>
        </div>
        <Butterfly rows={fly} left="Bengaluru" right="Outstation" format={lakhs} />
      </section>
    </main>
  );
}

/* ---------------------------------------------------------------- How they buy */

function BuyView({ snap }: { snap: GeoSnapshot }) {
  const [key, setKey] = useState<"nmv" | "orders">("nmv");
  const src = zoneRows(snap.sources, key);
  const segs = snap.segments.filter((s) => s.total.orders > 0);
  const blr = snap.zones.find((z) => /bengaluru|blr/i.test(z.name));
  const out = snap.zones.find((z) => /outstation/i.test(z.name));
  const baskets = [
    ...(blr ? [{ name: "Bengaluru", m: blr as Measures }] : []),
    ...(out ? [{ name: "Outstation", m: out as Measures }] : []),
    ...snap.tiers.map((t) => ({ name: t.name.replace(" (metros)", ""), m: t as Measures })),
  ];
  const maxAov = Math.max(...baskets.map((b) => aov(b.m)), 1);
  const f = key === "nmv" ? lakhs : (v: number) => count(v);

  return (
    <main className="geo-main is-three">
      <section className="geo-card">
        <div className="geo-card-head">
          <div><h2>Where the sale came from</h2><p>Sale source, Bengaluru vs outstation</p></div>
          <div className="geo-seg is-small">
            <button className={key === "nmv" ? "is-on" : ""} onClick={() => setKey("nmv")}>₹ value</button>
            <button className={key === "orders" ? "is-on" : ""} onClick={() => setKey("orders")}>Orders</button>
          </div>
        </div>
        <Butterfly rows={src} left="Bengaluru" right="Outstation" format={f} />
      </section>

      <section className="geo-card">
        <div className="geo-card-head"><div><h2>Who buys</h2><p>Customer segment by zone, {key === "nmv" ? "NMV" : "orders"}</p></div></div>
        <div className="geo-segs">
          {(["blr", "out"] as const).map((zk) => {
            const tot = segs.reduce((a, s) => a + s[zk][key], 0);
            return (
              <div key={zk} className="geo-segbox">
                <h4>{zk === "blr" ? "Bengaluru" : "Outstation"}<span>{f(tot)}</span></h4>
                <div className="geo-stack is-tall">
                  {segs.map((s, i) => <i key={s.name} style={{ width: `${(s[zk][key] / (tot || 1)) * 100}%`, background: [INK, "#d93a26", "#c9c6bd"][i % 3] }} />)}
                </div>
                <div className="geo-stack-keys">
                  {segs.map((s, i) => (
                    <div key={s.name}>
                      <span className="dot" style={{ background: [INK, "#d93a26", "#c9c6bd"][i % 3] }} />
                      <span>{s.name}</span>
                      <b>{pct(s[zk][key], tot)}</b>
                      <em>{f(s[zk][key])}</em>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <p className="geo-quiet">B2B is {pct(segs.find((s) => /b2b/i.test(s.name))?.blr.nmv ?? 0, blr?.nmv ?? 1)} of Bengaluru NMV and {pct(segs.find((s) => /b2b/i.test(s.name))?.out.nmv ?? 0, out?.nmv ?? 1)} outstation.</p>
      </section>

      <section className="geo-card">
        <div className="geo-card-head"><div><h2>Basket size</h2><p>Average order value and discount</p></div></div>
        <div className="geo-baskets">
          {baskets.map((b, i) => {
            const disc = b.m.gmv ? (b.m.gmv - b.m.nmv) / b.m.gmv : 0;
            return (
              <div key={b.name} className={`geo-basket ${i === 2 ? "is-gap" : ""}`}>
                <span className="name">{b.name}</span>
                <span className="bar"><i style={{ width: `${(aov(b.m) / maxAov) * 100}%`, background: i < 2 ? (i === 0 ? INK : "#d93a26") : TIER_COLORS[i - 2] }} /></span>
                <b>{rupees(aov(b.m))}</b>
                <small>{(disc * 100).toFixed(1)}% off · {count(b.m.orders)} orders</small>
              </div>
            );
          })}
        </div>
        <div className="geo-big-note">
          <p className="geo-eyebrow">Whole month</p>
          <p className="geo-big is-mid">{rupees(aov(snap.totals))}</p>
          <p className="geo-sub">average order · {pct(snap.totals.discount, snap.totals.gmv, 1)} average discount on GMV of {lakhs(snap.totals.gmv)}</p>
        </div>
      </section>
    </main>
  );
}

