// Why a call was missed, worked out from the CDE roster (shifts, week offs, planned breaks, daily login log) and who was on a call at that moment.
// The app's own reason comes first; the roster only explains it further. Names never live in this file: the roster is private data.
import { NOT_ASSIGNED, NO_EXPERT, dayOf, hourName, hourOf, parts, peak, type Call, type Request } from "./domain";

export type Break = { at: number; mins: number };
/** One CDE. from and to are minutes after midnight, India time. off is the week off, 0 = Sunday. accounts are their names in the calling app. */
export type Cde = { name: string; store: string; desk: string; from: number; to: number; off: number | null; breaks: Break[]; accounts: string[] };
export type LogStatus = "in" | "none" | "off";
export type DayLog = { status: LogStatus; online: number; onCall: number; onBreak: number };
export type Roster = { file: string; savedAt: string; cdes: Cde[]; /** day → CDE → what the login log says. */ log: Record<string, Record<string, DayLog>> };

export const CAUSES = {
  free: "Free, but did not pick up",
  busy: "On another call",
  break: "On a planned break",
  away: "On shift, but went offline",
  login: "Did not log in for the shift",
  off: "Week off, no cover",
  shift: "Nobody on shift at that hour",
  roster: "Store has no CDE in the roster",
  left: "Shopper left while it rang",
  closed: "Store was closed",
  failed: "Call failed",
} as const;
export type Cause = keyof typeof CAUSES;

/** How each cause is known, and what to do about it. */
export const CAUSE_INFO: Record<Cause, { sure: "Recorded" | "Likely"; how: string; todo: string }> = {
  free: { sure: "Likely", how: "The app rang an online CDE until time ran out. Someone on shift was not on a call or a planned break.", todo: "Speak to the CDEs below. Ask them to keep the tab open with sound on, and pick up within 25 seconds." },
  busy: { sure: "Likely", how: "The shopper waited in line, or every CDE on shift was on a call at that moment.", todo: "Add a second CDE to these stores in the hours below." },
  break: { sure: "Likely", how: "The call came in a planned break, and no other CDE was free.", todo: "Move breaks so two CDEs of one store are never away together, or name a cover." },
  away: { sure: "Recorded", how: "The app saw no CDE online, though someone was on shift. It does not save whether this was a break or a closed tab.", todo: "Ask the CDEs below why they were offline. Breaks outside the plan need a cover." },
  login: { sure: "Recorded", how: "A CDE was on shift, but the login log shows they never logged in that day.", todo: "Check logins 10 minutes after each shift starts, and send a backup." },
  off: { sure: "Recorded", how: "Every CDE of this store was on their week off.", todo: "Give this store a cover on that day." },
  shift: { sure: "Recorded", how: "No CDE shift of this store covers that time.", todo: "Move a shift to these hours, or show shoppers a booked call instead." },
  roster: { sure: "Recorded", how: "The roster lists nobody for this store.", todo: "Put a CDE on this store, or turn off its call button." },
  left: { sure: "Recorded", how: "The shopper closed the call before anyone picked up.", todo: "Pick up faster and call these people back." },
  closed: { sure: "Recorded", how: "The app says the store was closed.", todo: "Offer a booked call outside store hours." },
  failed: { sure: "Recorded", how: "The call could not connect.", todo: "Send these to the tech team with the time and product." },
};

/** Misses a better plan or a faster pick-up would have saved. */
export const FIXABLE: Cause[] = ["free", "busy", "break", "away", "login", "off", "shift"];

const words = (s: string) => s.toLowerCase().replace(/kormangala/g, "koramangala").replace(/channell/g, "chanel").replace(/chanel\s*(9|nine)/g, "chanelnine").split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["store", "brand", "retail", "hsr", "the", "nagar", "private", "limited", "india", "electronics"].includes(w));
export const account = (s: string) => s.toLowerCase().replace(/\(removed\)|\[.*?\]/g, "").replace(/^\s*epik\s+/, "").replace(/\s+/g, " ").trim();

export type Desk = { rosterOf: (store: string, day: string) => Cde[]; nameOf: (expert: string) => string };
const NEAR = 7 * 86_400_000;
/** Which CDEs take calls for a store on a day: where they answered within a week of it, and everyone the roster puts at that store. */
export function desks(roster: Roster, answered: Call[]): Desk {
  const byAccount = new Map(roster.cdes.flatMap((c) => [c.name, ...c.accounts].map((a) => [account(a), c.name] as const)));
  const nameOf = (expert: string) => byAccount.get(account(expert)) ?? "";
  const done = new Map<string, Map<string, Set<string>>>(), total = new Map<string, Map<string, number>>();
  for (const c of answered) {
    const name = nameOf(c.expert); if (!name) continue;
    const days = done.get(name) ?? new Map<string, Set<string>>(), n = total.get(name) ?? new Map<string, number>();
    days.set(c.store, (days.get(c.store) ?? new Set()).add(dayOf(c.at))); done.set(name, days);
    n.set(c.store, (n.get(c.store) ?? 0) + 1); total.set(name, n);
  }
  // Retail stores have another name in the calling app. The store where most of a CDE's calls came in gives the match.
  const alias = new Map<string, string>();
  for (const c of roster.cdes) { const n = [...(total.get(c.name) ?? [])].sort((a, b) => b[1] - a[1]), all = n.reduce((t, x) => t + x[1], 0); if (n[0] && n[0][1] >= 5 && n[0][1] / all > 0.5 && !alias.has(c.store)) alias.set(c.store, n[0][0]); }
  const kept = new Map<string, Cde[]>();
  const rosterOf = (store: string, day: string) => {
    const id = `${day}|${store}`; let list = kept.get(id);
    if (!list) {
      const want = words(store), at = Date.parse(day);
      list = roster.cdes.filter((c) => alias.get(c.store) === store || words(`${c.store} ${c.desk}`).some((w) => want.includes(w)) || [...(done.get(c.name)?.get(store) ?? [])].some((d) => Math.abs(Date.parse(d) - at) <= NEAR));
      kept.set(id, list);
    }
    return list;
  };
  return { rosterOf, nameOf };
}

const IST = 5.5 * 3_600_000, RING = 20_000;
export const minuteOf = (at: number) => Math.floor(((at + IST) % 86_400_000) / 60_000);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const logOf = (roster: Roster, c: Cde, day: string): DayLog | null => roster.log[day]?.[c.name] ?? null;
/** On their week off that day. The log wins over the usual week off, because people swap days. */
export const isOff = (roster: Roster, c: Cde, day: string) => { const l = logOf(roster, c, day); return l ? l.status === "off" : c.off === weekday(day); };
/** False on a day the log covers without this CDE: they had not joined yet. */
export const hadJoined = (roster: Roster, c: Cde, day: string) => !roster.log[day] || Boolean(roster.log[day][c.name]) || day >= (Object.keys(roster.log).sort().at(-1) ?? "");
export const onShift = (c: Cde, minute: number) => minute >= c.from && minute < c.to;
export const onBreak = (c: Cde, minute: number) => c.breaks.some((b) => minute >= b.at && minute < b.at + b.mins);

/** Dreame and Ecovacs calls go to their own desk (about 95% of answered ones did), so only that desk is asked about. */
function sameBrand(team: Cde[], product: string): Cde[] {
  const brand = /dreame|ecovacs/i.exec(product)?.[0].toLowerCase(), mine = brand ? team.filter((c) => c.desk.toLowerCase().includes(brand)) : [];
  return mine.length ? mine : team;
}

export type Why = { cause: Cause; /** The CDEs this is about. */ who: string[] };
/** Explains missed requests. Answered requests are left out of the map. */
export function explain(rows: Request[], roster: Roster, answered: Call[]): Map<string, Why> {
  const desk = desks(roster, answered), out = new Map<string, Why>(), talks = new Map<string, { from: number; to: number; who: string }[]>();
  for (const c of answered) { const t = { from: c.at, to: c.at + RING + c.seconds * 1000, who: desk.nameOf(c.expert) }, list = talks.get(dayOf(c.at)); if (list) list.push({ ...t, who: t.who || `?${c.store}` }); else talks.set(dayOf(c.at), [{ ...t, who: t.who || `?${c.store}` }]); }
  for (const r of rows) {
    if (r.answered) continue;
    out.set(r.id, one(r));
  }
  return out;

  function one(r: Request): Why {
    const say = (cause: Cause, who: Cde[] = []): Why => ({ cause, who: who.map((c) => c.name) });
    if (r.reason === "Store was closed") return say("closed");
    if (r.reason === "Failed") return say("failed");
    const at = r.missedAt ?? r.first, day = dayOf(at), minute = minuteOf(at), team = sameBrand(desk.rosterOf(r.store, day).filter((c) => hadJoined(roster, c, day)), r.product), online = r.reason !== NO_EXPERT && r.reason !== NOT_ASSIGNED;
    const talking = (talks.get(day) ?? []).filter((t) => at >= t.from && at < t.to), named = new Set(talking.map((t) => t.who)), unnamed = talking.filter((t) => t.who === `?${r.store}`).length;
    if (r.reason === "Waited too long in line") return say("busy", team.filter((c) => named.has(c.name)));
    if (!team.length) return say(r.reason === "Left before an answer" ? "left" : "roster");
    const shift = team.filter((c) => onShift(c, minute)), work = shift.filter((c) => !isOff(roster, c, day)), here = work.filter((c) => logOf(roster, c, day)?.status !== "none");
    const idle = here.filter((c) => !named.has(c.name)), ready = idle.filter((c) => !onBreak(c, minute)), busy = here.length > 0 && idle.length <= unnamed;
    if (!online) {
      if (!shift.length) return say("shift");
      if (!work.length) return say("off", shift);
      if (!here.length) return say("login", work);
      if (busy) return say("busy", here);
      return ready.length ? say("away", ready) : say("break", idle);
    }
    if (busy) return say("busy", here);
    if (idle.length && !ready.length) return say("break", idle);
    return r.reason === "Left before an answer" ? say("left", ready) : say("free", ready);
  }
}

export type HourRow = { hour: number; received: number; answered: number; missed: number; rate: number | null; /** CDEs on shift in this hour, on a usual day of the period. */ onShift: number; causes: Partial<Record<Cause, number>>; top: Cause | null };
export function hourly(rows: Request[], why: Map<string, Why>, roster: Roster | null, days: string[], /** The CDEs to count on a day; everyone when left out. */ teamOn: (day: string) => Cde[] = () => roster?.cdes ?? []): HourRow[] {
  const team = new Map(days.map((day) => [day, roster ? teamOn(day).filter((c) => hadJoined(roster, c, day) && !isOff(roster, c, day) && logOf(roster, c, day)?.status !== "none") : []]));
  return Array.from({ length: 24 }, (_, hour) => {
    const mine = rows.filter((r) => hourOf(r.first) === hour), answered = mine.filter((r) => r.answered).length, causes: Partial<Record<Cause, number>> = {};
    for (const r of mine) { const w = why.get(r.id); if (w) causes[w.cause] = (causes[w.cause] ?? 0) + 1; }
    const top = (Object.entries(causes) as [Cause, number][]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const staff = days.length ? days.reduce((t, day) => t + team.get(day)!.filter((c) => onShift(c, hour * 60 + 30)).length, 0) / days.length : 0;
    return { hour, received: mine.length, answered, missed: mine.length - answered, rate: mine.length ? answered / mine.length : null, onShift: staff, causes, top };
  });
}

export type CdeRow = { name: string; store: string; shift: [number, number]; days: number; noLogin: number; usualBreak: number | null; plannedBreak: number; answered: number; free: number; away: number };
/** One line per CDE: absences, breaks against the plan, and the missed calls that came while they were on shift. */
export function cdeRows(roster: Roster, rows: Request[], why: Map<string, Why>, answered: Call[], days: string[]): CdeRow[] {
  const desk = desks(roster, answered), wanted = new Set(days), n = new Map<string, number>(), hit = (cause: Cause) => { const m = new Map<string, number>(); for (const r of rows) { const w = why.get(r.id); if (w?.cause === cause) for (const name of w.who) m.set(name, (m.get(name) ?? 0) + 1); } return m; };
  for (const c of answered) if (wanted.has(dayOf(c.at))) { const name = desk.nameOf(c.expert); if (name) n.set(name, (n.get(name) ?? 0) + 1); }
  const free = hit("free"), away = hit("away");
  return roster.cdes.map((c) => {
    // Days before the first login are before they joined, not absences.
    const joined = Object.keys(roster.log).sort().find((d) => roster.log[d][c.name]?.status === "in") ?? "9999", logs = days.filter((d) => d >= joined).map((d) => logOf(roster, c, d)).filter((l) => l !== null), here = logs.filter((l) => l.status === "in");
    return { name: c.name, store: c.store, shift: [c.from, c.to] as [number, number], days: here.length, noLogin: logs.filter((l) => l.status === "none").length, usualBreak: here.length ? here.reduce((t, l) => t + l.onBreak, 0) / here.length : null, plannedBreak: c.breaks.reduce((t, b) => t + b.mins, 0), answered: n.get(c.name) ?? 0, free: free.get(c.name) ?? 0, away: away.get(c.name) ?? 0 };
  }).sort((a, b) => b.free + b.away - (a.free + a.away) || b.noLogin - a.noLogin);
}

export type Action = { cause: Cause; n: number; todo: string; where: string };
/** What to do, biggest reason first, with the store, hours and CDEs it is mostly about. */
export function actions(rows: Request[], why: Map<string, Why>): Action[] {
  const by = new Map<Cause, Request[]>();
  for (const r of rows) { const w = why.get(r.id); if (w) by.set(w.cause, [...(by.get(w.cause) ?? []), r]); }
  return [...by].map(([cause, list]) => {
    const store = parts(list, (r) => r.store)[0], busy = peak(list), who = new Map<string, number>();
    for (const r of list) for (const name of why.get(r.id)!.who) who.set(name, (who.get(name) ?? 0) + 1);
    const names = [...who].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => `${name} (${n})`);
    return { cause, n: list.length, todo: CAUSE_INFO[cause].todo, where: [`${CAUSES[cause]}.`, store ? `${store.name} ${store.n} of ${list.length}.` : "", busy && list.length >= 5 ? `Mostly ${hourName(busy.from)} to ${hourName(busy.from + 3)}.` : "", names.length ? `On duty: ${names.join(", ")}.` : ""].filter(Boolean).join(" ") };
  }).sort((a, b) => b.n - a.n).slice(0, 6);
}
