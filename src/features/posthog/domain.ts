// Turns PostHog's answers into the numbers and plain sentences on the page. No network here, so it is easy to test.
import type { Days } from "./queries";

export type Cell = string | number | null;
export type Step = { label: string; people: number; /** Usual time since the step before, in seconds. */ seconds: number | null };
/** raw = the value PostHog holds, kept on the server to ask for more. */
export type Split = { name: string; raw?: string; visited: number; carted: number; bought: number };
export type Day = { day: string; visited: number; carted: number };
export type ProductRow = { name: string; opened: number; added: number };
/** nothing = people who saw "no results" for these words. */
export type SearchRow = { words: string; people: number; nothing: number };
export type Reason = { label: string; times: number; raw: string[] };
export type Outcomes = { nobodyFree: number; minutes: number | null; stars: number | null; reviews: number; callWhy: Reason[]; payWhy: Reason[] };
export type LinkId = "main" | "source" | "device" | "checkout" | "calls" | "login" | "callers" | "daily" | "products" | "searches" | "outcomes";
export type Analysis = {
  main: Step[]; before: Step[]; sources: Split[]; devices: Split[]; checkout: Step[]; calls: Step[]; login: Step[]; callers: Step[];
  daily: Day[]; products: ProductRow[]; searches: SearchRow[]; outcomes: Outcomes; links: Record<LinkId, string>;
};

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const readPeriod = (raw: unknown): Period => PERIODS.find((p) => String(p) === raw) ?? 30;

const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;
/** Full IST days only, ending yesterday: today is still filling up, so it would look like a drop. `back` = periods earlier. */
export function fullDays(days: number, now: Date, back = 0): Days {
  const yesterday = Math.floor((now.getTime() + IST_MS) / DAY_MS) - 1 - days * back;
  const iso = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
  return { from: iso(yesterday - days + 1), to: iso(yesterday) };
}
export const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const text = (v: unknown) => String(v ?? "").trim();
export const rate = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null);

export function pct(value: number | null): string {
  if (value === null) return "–";
  const p = value * 100;
  return `${p === 0 || p >= 10 ? Math.round(p) : p >= 1 ? p.toFixed(1) : p.toFixed(2)}%`;
}
/** Share lost. Never rounds up to 100% while anybody is left. */
export function lost(from: number, to: number): string {
  const p = (1 - to / from) * 100;
  return from <= 0 ? "–" : p < 100 && p > 99 ? `${(Math.floor(p * 10) / 10).toFixed(1)}%` : `${Math.round(p)}%`;
}
export const int = (n: number) => Math.round(n).toLocaleString("en-IN");
export function duration(seconds: number | null): string {
  if (seconds === null) return "–";
  if (seconds < 90) return `${Math.round(seconds)} sec`;
  return seconds < 5400 ? `${(seconds / 60).toFixed(1).replace(/\.0$/, "")} min` : `${(seconds / 3600).toFixed(1)} hours`;
}

/** Search words and error messages are free text: hide anything that looks like a phone number or an email. */
export function hidePersonal(raw: string): string {
  return raw.replace(/\S+@\S+/g, "[email]").replace(/\+?\d(?:[\s-]?\d){7,}/g, "[number]").replace(/\s+/g, " ").trim().slice(0, 80);
}
const nice = (raw: string) => { const s = raw.replace(/[_-]+/g, " ").trim(); return s ? s[0].toUpperCase() + s.slice(1) : ""; };

type RawStep = { count?: unknown; custom_name?: unknown; name?: unknown; median_conversion_time?: unknown; breakdown_value?: unknown };
/** With no matching people PostHog sends no steps, so the names come from the question and the counts are 0. */
export function readSteps(results: unknown, labels: string[]): Step[] {
  const rows = Array.isArray(results) ? (results as RawStep[]) : [];
  return labels.map((label, i) => ({ label, people: num(rows[i]?.count), seconds: typeof rows[i]?.median_conversion_time === "number" && i > 0 ? (rows[i].median_conversion_time as number) : null }));
}

const NAMES: Record<string, string> = { paid_ad: "Paid ads", ai_assistant: "AI assistants" };
export const sourceName = (raw: string) => NAMES[raw] ?? nice(raw);
export function readSplits(results: unknown): Split[] {
  if (!Array.isArray(results)) return [];
  return (results as RawStep[][]).filter(Array.isArray).map((steps) => {
    const raw = text([steps[0]?.breakdown_value].flat()[0]);
    const known = Boolean(raw) && !raw.startsWith("$$_");
    return { name: known ? sourceName(raw) : "Not known", ...(known ? { raw } : {}), visited: num(steps[0]?.count), carted: num(steps[1]?.count), bought: num(steps[2]?.count) };
  }).sort((a, b) => b.visited - a.visited);
}

export function readDaily(results: unknown): Day[] {
  const [visits, carts] = (Array.isArray(results) ? results : []) as { days?: string[]; data?: number[] }[];
  return (visits?.days ?? []).map((day, i) => ({ day, visited: num(visits?.data?.[i]), carted: num(carts?.data?.[i]) }));
}

const table = (results: unknown): Cell[][] => (Array.isArray(results) ? (results as Cell[][]) : []);
export const readProducts = (results: unknown): ProductRow[] => table(results).map((r) => ({ name: text(r[0]), opened: num(r[1]), added: num(r[2]) })).filter((p) => p.name);
export const readSearches = (results: unknown): SearchRow[] => table(results).map((r) => ({ words: hidePersonal(text(r[0])), people: num(r[1]), nothing: num(r[2]) }))
  .filter((s) => s.words.length > 1 && !/\[(number|email)\]/.test(s.words));

const WHY: Record<string, string> = {
  sign_in: "Asked to log in first", in_app_browser: "Opened inside Instagram or Facebook", mic_blocked: "Microphone was blocked", other_tab: "On a call in another tab",
  closed: "Store was closed", no_team: "No team set for the store", team_has_no_agents: "Team has no people", no_agent_online: "Nobody was online", ring_timeout: "It rang, nobody picked up", queue_timeout: "Waited in line too long",
};
/** One line on what to do, for the reasons EPIK can act on. */
export const ADVICE: Record<string, string> = {
  [WHY.sign_in]: "They wanted to talk but were sent to log in. Try letting the call ring first and asking for the number after.",
  [WHY.in_app_browser]: "Calls do not work inside Instagram or Facebook. Show an “Open in Chrome” button there, mainly for people from ads.",
  [WHY.mic_blocked]: "Show a short picture on how to allow the microphone, with a button to try again.",
  [WHY.closed]: "They called outside store hours. Offer a booked call, or stay open in the busiest hours below.",
  [WHY.no_team]: "These stores have no team set. Set one for each store below.",
  [WHY.team_has_no_agents]: "The team has nobody in it. Add people for the stores below.",
  [WHY.no_agent_online]: "Every CDE was offline. Keep one online in the busiest hours below.",
  [WHY.ring_timeout]: "It rang and nobody picked up. Check who was on duty in the busiest hours below.",
  [WHY.queue_timeout]: "Every CDE was busy. Add a second one in the busiest hours below.",
};
export function readOutcomes(results: unknown): Outcomes {
  const rows = table(results);
  const of = (event: string) => rows.filter((r) => text(r[0]) === event);
  const value = (event: string, column: number) => { const v = of(event)[0]?.[column]; return typeof v === "number" ? v : null; };
  const reasons = (events: string[]): Reason[] => {
    const by = new Map<string, Reason>();
    for (const r of events.flatMap(of)) { const label = WHY[text(r[1])] ?? (hidePersonal(nice(text(r[1]))).replace(/\.$/, "") || "No reason saved"); const x = by.get(label) ?? { label, times: 0, raw: [] }; x.times += num(r[2]); x.raw.push(String(r[1] ?? "")); by.set(label, x); }
    return [...by.values()].sort((a, b) => b.times - a.times);
  };
  const seconds = value("el_call_ended", 4);
  return {
    nobodyFree: of("el_seller_nobody_free").reduce((t, r) => t + num(r[2]), 0), minutes: seconds === null ? null : seconds / 60, stars: value("el_cx_call_reviewed", 5),
    reviews: of("el_cx_call_reviewed").reduce((t, r) => t + num(r[2]), 0), callWhy: reasons(["el_cx_call_blocked", "el_seller_call_unanswered"]), payWhy: reasons(["payment_failed", "el_payment_failed"]),
  };
}

/** Words several people searched and got nothing for. One-off typos and half-typed words stay out. */
export const foundNothing = (searches: SearchRow[], count = 8) => searches.filter((s) => s.people >= 3 && s.nothing >= 5).sort((a, b) => b.nothing - a.nothing).slice(0, count);

/** Product names run long: "Apple iPhone 15 | 128GB | Blue" is enough. */
export const shortName = (name: string) => { const s = name.split("|").slice(0, 3).join("|").trim(); return s.length > 60 ? `${s.slice(0, 59).replace(/[\s|]+$/, "")}…` : s; };

/** Products many people open but few add, against the average of the list. */
export function lookedNotAdded(products: ProductRow[], count = 6): ProductRow[] {
  const average = rate(products.reduce((t, p) => t + p.added, 0), products.reduce((t, p) => t + p.opened, 0)) ?? 0;
  const missed = (p: ProductRow) => average * p.opened - p.added;
  return products.filter((p) => p.opened >= 100 && missed(p) > 0).sort((a, b) => missed(b) - missed(a)).slice(0, count);
}

/** Splits big enough to compare fairly. */
export const fair = (splits: Split[]) => splits.filter((s) => s.visited >= 500 && s.name !== "Not known");
/** The period before only counts if PostHog was already collecting properly then. */
export const comparable = (now: number, before: number) => before > 0 && before >= now * 0.2;

/** Average daily share adding to cart: the last 7 days, and the days before them. */
export function lastWeek(daily: Day[]): { last: number; earlier: number } | null {
  if (daily.length < 21) return null;
  const mean = (days: Day[]) => days.reduce((t, d) => t + (rate(d.carted, d.visited) ?? 0), 0) / days.length;
  return { last: mean(daily.slice(-7)), earlier: mean(daily.slice(0, -7)) };
}

export function dropInsights(a: Analysis): string[] {
  const out: string[] = [];
  const [visited, carted] = a.main.map((s) => s.people), [oldVisited, oldCarted] = a.before.map((s) => s.people);
  if (!visited) return out;
  out.push(`${int(visited - carted)} of ${int(visited)} visitors leave without adding anything to the cart.`);
  const now = rate(carted, visited)!, was = rate(oldCarted, oldVisited);
  const week = lastWeek(a.daily), turn = week && week.earlier > 0 && Math.abs(week.last / week.earlier - 1) >= 0.25 ? `The last 7 days are ${week.last > week.earlier ? "better" : "worse"}: ${pct(week.last)} a day, against ${pct(week.earlier)} on the days before.` : null;
  if (was && comparable(visited, oldVisited) && Math.abs(now / was - 1) >= 0.1) out.push(`Adding to cart is ${now > was ? "up" : "down"}: ${pct(now)} of visitors, ${pct(was)} in the period before.${turn ? ` ${turn}` : ""}`);
  else if (turn) out.push(`Adding to cart: ${turn[0].toLowerCase()}${turn.slice(1)}`);
  const [, , pressed, paid] = a.checkout.map((s) => s.people);
  if (pressed >= 20) out.push(`On EPIK Live, ${int(pressed)} people pressed pay and PostHog saw ${int(paid)} pay. The other ${int(pressed - paid)} came closest to buying: follow up with them first.`);
  const sources = fair(a.sources), all = a.sources.reduce((t, s) => t + s.visited, 0), top = sources[0];
  const better = sources.slice(1).sort((x, y) => y.carted / y.visited - x.carted / x.visited)[0];
  if (top && better && better.carted / better.visited > top.carted / top.visited) out.push(`${top.name} bring ${pct(top.visited / all)} of visitors and ${pct(top.carted / top.visited)} of them add to cart. From ${better.name === "AI assistants" ? better.name : better.name.toLowerCase()} it is ${pct(better.carted / better.visited)}.`);
  const phone = a.devices.find((d) => d.name === "Mobile"), desk = a.devices.find((d) => d.name === "Desktop");
  if (phone && desk && phone.bought >= 20 && desk.bought >= 20) {
    const times = (desk.bought / desk.visited) / (phone.bought / phone.visited);
    if (times >= 1.5) out.push(`A desktop visitor is ${times.toFixed(1)} times as likely to buy as a mobile visitor, but ${pct(phone.visited / all)} of visitors are on mobile.`);
  }
  const look = lookedNotAdded(a.products, 1)[0];
  if (look) out.push(`${int(look.opened)} people opened ${shortName(look.name)} and ${int(look.added)} added it. Check its price, photos and stock.`);
  return out;
}

export function voiceInsights(a: Analysis): string[] {
  const out: string[] = [];
  const top = a.searches[0], empty = foundNothing(a.searches, 3);
  if (top) out.push(`Most searched: “${top.words}”, by ${int(top.people)} people.`);
  if (empty[0]) out.push(`${int(empty[0].nothing)} people saw no results for “${empty[0].words}”${empty.length > 1 ? `. Next: ${empty.slice(1).map((s) => `“${s.words}”`).join(", ")}` : ""}. Stock these, or make search find them.`);
  const [tapped, , answered] = a.calls.map((s) => s.people), [asked, rang] = a.login.map((s) => s.people);
  if (tapped) out.push(`${int(tapped)} people tapped call and ${int(answered)} of them got an answered call (${pct(rate(answered, tapped))}).`);
  if (asked >= 20) out.push(`${int(asked)} people were asked to log in before a call. For ${int(asked - rang)} of them no call rang after that.`);
  if (a.outcomes.nobodyFree) out.push(`${int(a.outcomes.nobodyFree)} times a shopper wanted a CDE and nobody was free.`);
  const [callers, buyers] = a.callers.map((s) => s.people), [visited, , bought] = a.main.map((s) => s.people);
  if (callers >= 30 && visited) out.push(`${pct(rate(buyers, callers))} of people who had a call paid online after it, against ${pct(rate(bought, visited))} of all visitors. Callers may already be keener, so this is a hint, not proof.`);
  return out;
}
