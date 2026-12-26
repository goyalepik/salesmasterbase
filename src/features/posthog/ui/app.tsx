import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { EpikLogo } from "@/features/brand/epik-logo";
import { PERIODS, comparable, dayLabel, dropInsights, duration, fair, foundNothing, fullDays, int, lookedNotAdded, lost, pct, rate, shortName, voiceInsights, type Analysis, type Day, type Period, type Reason, type Split, type Step } from "../domain";
import type { Look } from "../drill";
import type { Loaded } from "../load";
import type { FunnelId } from "../queries";
import type { Why } from "../why";
import { DrillHost, Tap } from "./drill";
import { WhyTab } from "./why";

// Same look as Market Intel (its market.css is loaded on this page too), so the two read as one product.

export type Tab = "why" | "dropoff" | "transcripts";
export const readTab = (raw: unknown): Tab => TABS.find((t) => t.id === raw)?.id ?? "why";
const TABS: { id: Tab; label: string; lede: string }[] = [
  { id: "why", label: "Why they leave", lede: "What stopped people from buying, tested against what they did on the website." },
  { id: "dropoff", label: "Drop-off", lede: "From visiting the website to adding to cart to buying." },
  { id: "transcripts", label: "Transcript analysis", lede: "What shoppers type in search, and how their video calls end." },
];
const href = (tab: Tab, days: Period) => `/posthog?t=${tab}&r=${days}`;

const Check = ({ to, what }: { to: string; what: string }) => <a className="mi-link ph-check" href={to} target="_blank" rel="noreferrer" aria-label={`Check ${what} in PostHog`}>PostHog<ArrowUpRight size={13} /></a>;

function Card({ title, sub, link, children, className = "" }: { title: string; sub?: string; link?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`mi-card ${className}`}>
      <div className="mi-card-head"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{link ? <Check to={link} what={title} /> : null}</div>
      <div className="mi-card-body">{children}</div>
    </section>
  );
}

const Findings = ({ lines }: { lines: string[] }) => (
  <Card title="What this tells us" className="ph-find">{lines.length ? <ol className="mi-calls">{lines.map((l) => <li key={l}>{l}</li>)}</ol> : <p className="mi-empty">Not enough data in these days.</p>}</Card>
);

function Bars({ rows, empty, kind, tone = "var(--accent)" }: { rows: Pick<Reason, "label" | "times">[]; empty: string; kind: "call" | "pay" | "search" | "nothing"; tone?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.times));
  if (!rows.length) return <p className="mi-empty">{empty}</p>;
  return <ul className="mi-bars ph-bars">{rows.map((r) => <li key={r.label}><Tap title={kind === "search" ? `Searched “${r.label}”` : kind === "nothing" ? `No results for “${r.label}”` : r.label} look={{ kind, key: r.label }}><span className="mi-bars-l" title={r.label}>{r.label}</span><span className="mi-bars-t"><i style={{ width: `${(r.times / max) * 100}%`, background: tone }} /></span><b>{int(r.times)}</b></Tap></li>)}</ul>;
}

/** Big steps side by side, with the share lost between them. */
/** The panel counts everyone; the funnel only counts people who did the steps in order. Say both numbers. */
const DID = (s: Step, first: boolean) => (first ? "" : `The funnel shows ${int(s.people)}, because it only counts people who did every step before this one, in order.`);
const LEFT = (from: Step, to: Step) => `They did not do the next step at any time in these days. The funnel shows ${int(from.people - to.people)}, because it only counts people who did the steps in order.`;
function Steps({ steps, before, id }: { steps: Step[]; before?: Step[]; id: FunnelId }) {
  const compare = before && comparable(steps[0].people, before[0].people);
  return (
    <ol className="ph-steps">
      {steps.map((s, i) => {
        const prev = steps[i - 1];
        return (
          <li key={s.label}>
            {prev ? <Tap className="ph-lost" title={`${prev.label}, then left`} look={{ kind: "left", key: id, step: i - 1 }} say={LEFT(prev, s)}><b>{lost(prev.people, s.people)}</b><span>left</span></Tap> : null}
            <Tap className="ph-step" title={s.label} look={{ kind: "did", key: id, step: i }} say={DID(s, i === 0)}>
              <span>{s.label}</span><strong>{int(s.people)}</strong>
              <small>{prev ? `${pct(rate(s.people, prev.people))} of ${prev.label.toLowerCase()}` : "people"}{compare ? ` · was ${int(before[i].people)}` : ""}</small>
              <i className="mi-meter"><i style={{ width: `${(rate(s.people, steps[0].people) ?? 0) * 100}%` }} /></i>
            </Tap>
          </li>
        );
      })}
    </ol>
  );
}

function PerDay({ days, link }: { days: Day[]; link: string }) {
  const rates = days.map((d) => rate(d.carted, d.visited) ?? 0), max = Math.max(0.0001, ...rates);
  if (!days.length) return null;
  return (
    <div className="ph-days">
      <div className="ph-days-head"><b>Visitors who added to cart, by day</b><span>highest {pct(max)}</span><Check to={link} what="visitors by day" /></div>
      <div className="ph-days-bars">
        {days.map((d, i) => <Tap key={d.day} title={`Visitors on ${dayLabel(d.day)}`} look={{ kind: "day", key: d.day.slice(0, 10) }} say={`${int(d.carted)} of them (${pct(rates[i])}) added to cart.`} label={`${dayLabel(d.day)}: ${int(d.carted)} of ${int(d.visited)} visitors (${pct(rates[i])})`}><i style={{ height: `${(rates[i] / max) * 100}%` }} /></Tap>)}
      </div>
      <div className="ph-days-axis"><span>{dayLabel(days[0].day)}</span><span>{dayLabel(days[days.length - 1].day)}</span></div>
    </div>
  );
}

function Splits({ rows, first, kind }: { rows: Split[]; first: string; kind: "source" | "device" }) {
  return (
    <table className="mi-table ph-table"><thead><tr><th>{first}</th><th>Visited</th><th>Added</th><th>Bought</th></tr></thead>
      <tbody>{rows.map((s) => <tr key={s.name}><td className="mi-td-name"><Tap title={s.name} look={{ kind, key: s.name }} say={`${int(s.carted)} added to cart and ${int(s.bought)} bought.`}>{s.name}</Tap></td><td>{int(s.visited)}</td><td>{int(s.carted)} <small>{pct(rate(s.carted, s.visited))}</small></td><td>{int(s.bought)}</td></tr>)}</tbody></table>
  );
}

function DropOff({ a }: { a: Analysis }) {
  const looked = lookedNotAdded(a.products, 5), first = a.checkout[0].people;
  return (
    <div className="mi-grid ph-grid">
      <Card title="Visited to bought" sub="Each person once, steps in order, within 14 days." link={a.links.main} className="ph-hero"><Steps id="main" steps={a.main} before={a.before} /><PerDay days={a.daily} link={a.links.daily} /></Card>
      <Card title="EPIK Live checkout" sub="Where people stop after Buy now." link={a.links.checkout}>
        <ul className="ph-stack">{a.checkout.map((s, i) => <li key={s.label}><Tap title={i ? `${a.checkout[i - 1].label}, then left` : s.label} look={i ? { kind: "left", key: "checkout", step: i - 1 } : { kind: "did", key: "checkout", step: 0 }} say={i ? LEFT(a.checkout[i - 1], s) : DID(s, true)}><div><span>{s.label}</span><b>{int(s.people)}</b><small>{i ? `${lost(a.checkout[i - 1].people, s.people)} left` : "people"}</small></div><i className="mi-meter"><i style={{ width: `${(rate(s.people, first) ?? 0) * 100}%` }} /></i></Tap></li>)}</ul>
        {a.checkout[3].people ? <p className="mi-note">Usual time from pressing pay to paid: {duration(a.checkout[3].seconds)}.</p> : null}
      </Card>
      <Findings lines={dropInsights(a)} />
      <Card title="Where they come from" sub="Counted from the first landing page." link={a.links.source}>
        <Splits rows={fair(a.sources).slice(0, 4)} first="Source" kind="source" />
      </Card>
      <Card title="What they use" sub="Counted from the first landing page." link={a.links.device}><Splits rows={fair(a.devices).slice(0, 3)} first="Device" kind="device" /></Card>
      <Card title="Opened a lot, added little" sub="Fewer adds than the average product." link={a.links.products}>
        {looked.length ? <table className="mi-table ph-table is-wide"><thead><tr><th>Product</th><th>Opened</th><th>Added</th></tr></thead><tbody>{looked.map((p) => <tr key={p.name}><td title={p.name}><Tap title={p.name} look={{ kind: "product", key: p.name }} say={`${int(p.added)} of them added it.`}>{shortName(p.name)}</Tap></td><td>{int(p.opened)}</td><td>{int(p.added)} <small>{pct(rate(p.added, p.opened))}</small></td></tr>)}</tbody></table> : <p className="mi-empty">No product stands out.</p>}
      </Card>
    </div>
  );
}

function Transcripts({ a }: { a: Analysis }) {
  const o = a.outcomes;
  const facts: [string, string, Look?][] = [["Usual call", o.minutes === null ? "–" : `${o.minutes.toFixed(1)} min`], ["Nobody was free", `${int(o.nobodyFree)} times`, { kind: "free", key: "" }], ["Rating", o.stars === null ? "–" : `${o.stars.toFixed(1)} of 5`], ["Ratings given", int(o.reviews)]];
  return (
    <div className="mi-grid ph-grid">
      <Card title="Tapped call to answered" sub="Each person once, steps in order, within 14 days." link={a.links.calls} className="ph-hero"><Steps id="calls" steps={a.calls} /><dl className="ph-facts">{facts.map(([k, v, look]) => <div key={k}><dt>{k}</dt><dd>{look ? <Tap title={k} look={look}>{v}</Tap> : v}</dd></div>)}</dl></Card>
      <Card title="Why calls do not happen" sub="Number of times." link={a.links.outcomes}><Bars kind="call" rows={o.callWhy.slice(0, 6)} empty="No failed calls." tone="#c2410c" /></Card>
      <Findings lines={voiceInsights(a)} />
      <Card title="What they search for" sub="People who pressed search." link={a.links.searches}><Bars kind="search" rows={a.searches.slice(0, 6).map((s) => ({ label: s.words, times: s.people }))} empty="No searches in these days." /></Card>
      <Card title="Searched and found nothing" sub="People who saw “no results”." link={a.links.searches}><Bars kind="nothing" rows={foundNothing(a.searches, 6).map((s) => ({ label: s.words, times: s.nothing }))} empty="Nothing stands out." tone="#c2410c" /></Card>
      <Card title="Why payments fail" sub="Number of times." link={a.links.outcomes}><Bars kind="pay" rows={o.payWhy.slice(0, 5)} empty="No failed payments seen." tone="#c2410c" /></Card>
    </div>
  );
}

function Bar({ tab, days, note }: { tab: Tab; days: Period; note?: string }) {
  return (
    <header className="mi-nav">
      <Link href="/" className="mi-brand" aria-label="EPIK home"><EpikLogo height={15} className="text-[#00239b]" /><span>PostHog Analysis</span></Link>
      <nav className="mi-tabs ph-tabs" aria-label="Sections">{TABS.map((t) => <Link key={t.id} href={href(t.id, days)} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}</nav>
      {note ? <div className="mi-nav-end"><span className="mi-edition">{note}</span></div> : null}
    </header>
  );
}

export function PostHogApp({ loaded, why, tab, days }: { loaded: Loaded; why: Why | null; tab: Tab; days: Period }) {
  const { analysis: a, readAt, problem } = loaded, d = fullDays(days, new Date()), now = TABS.find((t) => t.id === tab)!;
  const time = readAt ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(readAt) : null;
  return (
    <div className="mi ph">
      <Bar tab={tab} days={days} note={time ? `Read from PostHog at ${time}` : undefined} />
      <main className="mi-main">
        {a || why ? (
          <div className="mi-page">
            <header className="mi-head">
              <div className="mi-head-text"><h1>PostHog Analysis</h1><p><b>Atishay-Bhavya</b> · {now.lede}</p></div>
              <div className="mi-head-right"><span className="mi-edition">{dayLabel(d.from)} to {dayLabel(d.to)}</span><nav className="mi-seg ph-seg" aria-label="Period">{PERIODS.map((p) => <Link key={p} href={href(tab, p)} aria-current={p === days ? "true" : undefined}>{p} days</Link>)}</nav></div>
            </header>
            {problem ? <p className="ph-problem" role="status">{problem} Showing numbers read at {time}.</p> : null}
            {why ? <WhyTab why={why} period={`${dayLabel(d.from)} to ${dayLabel(d.to)}`} /> : a ? <><DrillHost key={`${tab}${days}`} days={days} period={`${dayLabel(d.from)} to ${dayLabel(d.to)}`}>{tab === "dropoff" ? <DropOff a={a} /> : <Transcripts a={a} />}</DrillHost>
            <p className="mi-note">Tap any bar, step or name to see who, where and when. {tab === "dropoff" ? "Bought means an online payment PostHog saw. Cash on delivery and orders taken by CDEs are not in it, so real sales are higher. " : "PostHog does not store the words spoken on calls. "}Every PostHog link opens the same numbers in PostHog.</p></> : null}
          </div>
        ) : <div className="mi-missing"><h1>PostHog Analysis</h1><p>{problem}</p></div>}
      </main>
    </div>
  );
}

/** Shown while PostHog works out the numbers (up to about 10 seconds the first time). */
export const PostHogWaiting = ({ tab, days }: { tab: Tab; days: Period }) => (
  <div className="mi ph"><Bar tab={tab} days={days} /><main className="mi-main"><div className="mi-missing" role="status"><h1>Reading PostHog</h1><p>The first look at a period takes about 10 seconds.</p></div></main></div>
);
