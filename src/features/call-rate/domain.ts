// Open call rate: how many call requests from shoppers were answered, who still needs a call back, and which products had nobody to answer.
// Read once from the Cockpit calls and bookings pages. Repeat taps count as one request.

/** One line of the Cockpit calls page. at is the time in milliseconds. */
export type Call = { id: string; at: number; seller: string; store: string; product: string; phone: string; expert: string; status: string; reason: string; outcome: string; seconds: number };
export type Booking = { at: number; phone: string; name: string; store: string; product: string; expert: string; status: string };
export type Snapshot = { readAt: string; calls: Call[]; bookings: Booking[] };

/** Taps by one person for one product count as one request while they are no more than this far apart. */
export const GAP = 30 * 60_000;
export const NO_EXPERT = "No expert online";
export const NOT_ASSIGNED = "No expert assigned";
const REASONS = [NOT_ASSIGNED, NO_EXPERT, "Nobody answered", "Waited too long in line", "Store was closed", "Failed", "Left before an answer"];

export type Request = {
  id: string; phone: string; product: string; store: string; first: number; last: number; taps: number;
  answered: boolean;
  /** Why it was not answered. With several reasons, the one the team can fix comes first. */
  reason: string;
  expert: string; outcome: string; seconds: number;
};

export const isAnswered = (c: Call) => c.status === "Answered" || c.status === "Live now";
/** The Cockpit says "Pod had no experts" when nobody is assigned to take the call. */
const why = (c: Call) => (c.status !== "Missed" ? c.status : c.reason === "Pod had no experts" ? NOT_ASSIGNED : c.reason || "Nobody answered");
const nobodyThere = (r: Request) => r.reason === NO_EXPERT || r.reason === NOT_ASSIGNED;
const rank = (reason: string) => { const i = REASONS.indexOf(reason); return i < 0 ? REASONS.length : i; };

/** Turns taps into requests. A tap on the store itself, with no product, is a request for that store. */
export function toRequests(calls: Call[]): Request[] {
  const open = new Map<string, Request>(), out: Request[] = [];
  for (const c of [...calls].sort((a, b) => a.at - b.at)) {
    const key = `${c.phone}|${c.product || `store:${c.store}`}`, now = open.get(key), yes = isAnswered(c), reason = yes ? "" : why(c);
    if (!now || c.at - now.last > GAP) {
      const r: Request = { id: c.id, phone: c.phone, product: c.product, store: c.store, first: c.at, last: c.at, taps: 1, answered: yes, reason, expert: c.expert, outcome: c.outcome, seconds: c.seconds };
      open.set(key, r); out.push(r);
      continue;
    }
    now.last = c.at; now.taps += 1; now.store = c.store; now.seconds += c.seconds;
    if (yes) { now.answered = true; now.expert = c.expert || now.expert; now.outcome = c.outcome || now.outcome; }
    else if (!now.reason || rank(reason) < rank(now.reason)) now.reason = reason;
  }
  for (const r of out) if (r.answered) r.reason = "";
  return out.sort((a, b) => b.last - a.last);
}

/** Numbers that look like EPIK's own or test phones: they called this many different stores, or are one digit repeated. */
export const TEAM_STORES = 5;
export function teamPhones(calls: Call[]): { phone: string; stores: number; taps: number }[] {
  const map = new Map<string, { stores: Set<string>; taps: number }>();
  for (const c of calls) { const x = map.get(c.phone) ?? { stores: new Set<string>(), taps: 0 }; x.stores.add(c.store); x.taps += 1; map.set(c.phone, x); }
  return [...map].filter(([phone, x]) => x.stores.size >= TEAM_STORES || /(\d)\1{8}$/.test(phone)).map(([phone, x]) => ({ phone, stores: x.stores.size, taps: x.taps })).sort((a, b) => b.taps - a.taps);
}

export type Count = { requests: number; answered: number; missed: number; taps: number; people: number; rate: number | null };
export function count(rows: Request[]): Count {
  const answered = rows.filter((r) => r.answered).length;
  return { requests: rows.length, answered, missed: rows.length - answered, taps: rows.reduce((t, r) => t + r.taps, 0), people: new Set(rows.map((r) => r.phone)).size, rate: rows.length ? answered / rows.length : null };
}

export type Group = Count & { name: string; noExpert: number; experts: string[]; stores: string[]; waiting: number };
/** One line per product or store, most missed first. waiting = people still to be called back. */
export function groups(rows: Request[], by: "product" | "store", back: Set<string> = new Set()): Group[] {
  const map = new Map<string, Request[]>();
  for (const r of rows) if (r[by]) { const list = map.get(r[by]); if (list) list.push(r); else map.set(r[by], [r]); }
  return [...map].map(([name, list]) => ({
    name, ...count(list),
    noExpert: list.filter(nobodyThere).length,
    experts: [...new Set(list.filter((r) => r.answered && r.expert).map((r) => r.expert))],
    stores: [...new Set(list.map((r) => r.store))],
    waiting: new Set(list.filter((r) => !r.answered && back.has(r.phone)).map((r) => r.phone)).size,
  })).sort((a, b) => b.missed - a.missed || b.requests - a.requests);
}

export function reasons(rows: Request[]): { name: string; n: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) if (!r.answered) map.set(r.reason, (map.get(r.reason) ?? 0) + 1);
  return [...map].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
}

export type Person = { phone: string; name: string; products: string[]; stores: string[]; missed: number; taps: number; last: number; reason: string; spokeBefore: boolean; booking: Booking | null; requests: Request[] };
/** People whose latest request was missed and who have not had an answered call since. Most taps first. */
export function callBacks(rows: Request[], all: Request[], bookings: Booking[], now: number): Person[] {
  const lastYes = new Map<string, number>(), names = new Map<string, string>(), next = new Map<string, Booking>(), mine = new Map<string, Request[]>();
  for (const r of all) {
    if (r.answered) lastYes.set(r.phone, Math.max(lastYes.get(r.phone) ?? 0, r.last));
    const list = mine.get(r.phone); if (list) list.push(r); else mine.set(r.phone, [r]);
  }
  for (const b of bookings) {
    if (b.name) names.set(b.phone, b.name);
    const had = next.get(b.phone);
    if (b.status === "Booked" && b.at > now && (!had || b.at < had.at)) next.set(b.phone, b);
  }
  const map = new Map<string, Request[]>();
  for (const r of rows) if (!r.answered && r.last > (lastYes.get(r.phone) ?? 0)) { const list = map.get(r.phone); if (list) list.push(r); else map.set(r.phone, [r]); }
  return [...map].map(([phone, list]) => {
    const latest = list.reduce((a, b) => (b.last > a.last ? b : a));
    return {
      phone, name: names.get(phone) ?? "", products: [...new Set(list.map((r) => r.product).filter(Boolean))], stores: [...new Set(list.map((r) => r.store))],
      missed: list.length, taps: list.reduce((t, r) => t + r.taps, 0), last: latest.last, reason: latest.reason,
      spokeBefore: lastYes.has(phone), booking: next.get(phone) ?? null, requests: mine.get(phone) ?? list,
    };
  }).sort((a, b) => b.taps - a.taps || b.last - a.last);
}

const IST = 5.5 * 3_600_000;
export const dayOf = (at: number) => new Date(at + IST).toISOString().slice(0, 10);
export const hourOf = (at: number) => new Date(at + IST).getUTCHours();

export type Slot = { key: string; answered: number; missed: number };
function slots(rows: Request[], keys: string[], keyOf: (r: Request) => string): Slot[] {
  const map = new Map(keys.map((key) => [key, { key, answered: 0, missed: 0 }]));
  for (const r of rows) { const s = map.get(keyOf(r)); if (s) s[r.answered ? "answered" : "missed"] += 1; }
  return [...map.values()];
}
/** Every day between the first and last request, quiet days included. */
export function byDay(rows: Request[]): Slot[] {
  if (!rows.length) return [];
  const at = rows.map((r) => r.first), keys: string[] = [], end = dayOf(Math.max(...at));
  for (let t = Math.min(...at); keys.at(-1) !== end; t += 86_400_000) keys.push(dayOf(t));
  return slots(rows, keys, (r) => dayOf(r.first));
}
export const byHour = (rows: Request[]) => slots(rows, Array.from({ length: 24 }, (_, i) => String(i)), (r) => String(hourOf(r.first)));

export type Rebook = { phone: string; name: string; slots: Booking[] };
/** People whose booked call did not take place, with no answered call since and no new booking. Newest first. */
export function toRebook(past: Booking[], all: Request[], bookings: Booking[], now: number): Rebook[] {
  const spoke = new Map<string, number>(), again = new Set(bookings.filter((b) => b.status === "Booked" && b.at > now).map((b) => b.phone)), map = new Map<string, Booking[]>();
  for (const r of all) if (r.answered) spoke.set(r.phone, Math.max(spoke.get(r.phone) ?? 0, r.last));
  for (const b of past) if (b.status === "Missed" && !again.has(b.phone) && (spoke.get(b.phone) ?? 0) < b.at - 3_600_000) map.set(b.phone, [...(map.get(b.phone) ?? []), b]);
  return [...map].map(([phone, list]) => ({ phone, name: list.find((b) => b.name)?.name ?? "", slots: list.sort((a, b) => b.at - a.at) })).sort((a, b) => b.slots[0].at - a.slots[0].at);
}

export type Expert = { name: string; calls: number; people: number; seconds: number; short: number };
/** Every answered call, not grouped. short = under 30 seconds, usually a dropped call. */
export function experts(calls: Call[]): Expert[] {
  const map = new Map<string, Call[]>();
  for (const c of calls) if (isAnswered(c) && c.expert) { const list = map.get(c.expert); if (list) list.push(c); else map.set(c.expert, [c]); }
  return [...map].map(([name, l]) => ({ name, calls: l.length, people: new Set(l.map((c) => c.phone)).size, seconds: l.reduce((t, c) => t + c.seconds, 0) / l.length, short: l.filter((c) => c.status === "Answered" && c.seconds < 30).length })).sort((a, b) => b.calls - a.calls);
}

/** A cell that opens cleanly in Excel: quotes escaped, and nothing that could run as a formula. */
export const cell = (v: string | number) => { const s = String(v); return `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
export const csv = (head: string[], rows: (string | number)[][]) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}`;

export const percent = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
export const int = (n: number) => n.toLocaleString("en-IN");
export const phoneOf = (p: string) => p.replace(/^\+91(\d{5})(\d{5})$/, "$1 $2");
export const when = (at: number) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(at);
export const lasted = (s: number) => (s < 60 ? `${Math.round(s)} sec` : `${Math.round(s / 60)} min`);
