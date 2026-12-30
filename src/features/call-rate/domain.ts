// Open call rate: how many call requests from shoppers were answered, who still needs a call back, and which products had nobody to answer.
// Read from the Cockpit calls and bookings pages once, then kept up to date from PostHog (live.ts). Repeat taps count as one request.

/** One line of the Cockpit calls page. at is the time in milliseconds. */
export type Call = { id: string; at: number; seller: string; store: string; product: string; phone: string; expert: string; status: string; reason: string; outcome: string; seconds: number };
export type Booking = { at: number; phone: string; name: string; store: string; product: string; expert: string; status: string };
export type Snapshot = { readAt: string; calls: Call[]; bookings: Booking[] };

/** Starts the stand-in for a shopper whose phone number PostHog does not have. */
export const NO_NUMBER = "?";
export const hasNumber = (phone: string) => !phone.startsWith(NO_NUMBER);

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
  /** When the tap that gave the reason was made. */
  missedAt?: number;
  /** The CDEs who were on duty for a missed call, from the roster (roster.ts). */
  who?: string[];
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
      const r: Request = { id: c.id, phone: c.phone, product: c.product, store: c.store, first: c.at, last: c.at, taps: 1, answered: yes, reason, expert: c.expert, outcome: c.outcome, seconds: c.seconds, missedAt: c.at };
      open.set(key, r); out.push(r);
      continue;
    }
    now.last = c.at; now.taps += 1; now.store = c.store; now.seconds += c.seconds;
    if (yes) { now.answered = true; now.expert = c.expert || now.expert; now.outcome = c.outcome || now.outcome; }
    else if (!now.reason || rank(reason) < rank(now.reason)) { now.reason = reason; now.missedAt = c.at; }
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
export const phoneOf = (p: string) => (!hasNumber(p) ? "Number not known" : p.replace(/^\+91(\d{5})(\d{5})$/, "$1 $2"));
export const when = (at: number) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(at);
export const lasted = (s: number) => (s < 60 ? `${Math.round(s)} sec` : `${Math.round(s / 60)} min`);

export const hourName = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "am" : "pm"}`;

export type Part = { name: string; n: number; answered: number; missed: number };
/** Rows per product, store, expert or reason, most first. Rows without one are left out. */
export function parts(rows: Request[], of: (r: Request) => string): Part[] {
  const map = new Map<string, Part>();
  for (const r of rows) { const name = of(r); if (!name) continue; const p = map.get(name) ?? { name, n: 0, answered: 0, missed: 0 }; p.n += 1; p[r.answered ? "answered" : "missed"] += 1; map.set(name, p); }
  return [...map.values()].sort((a, b) => b.n - a.n || b.missed - a.missed);
}

/** The three hours in a row with the most rows. */
export function peak(rows: Request[]): { from: number; n: number } | null {
  if (!rows.length) return null;
  const hours = Array.from({ length: 24 }, () => 0);
  for (const r of rows) hours[hourOf(r.first)] += 1;
  let best = { from: 0, n: -1 };
  for (let h = 0; h <= 21; h++) { const n = hours[h] + hours[h + 1] + hours[h + 2]; if (n > best.n) best = { from: h, n }; }
  return best;
}

/** Plain sentences about a group of rows, against everything in the same period. Small groups say little, so they get fewer lines. */
export function findings(rows: Request[], all: Request[], what = "requests"): string[] {
  const out: string[] = [], share = (n: number) => percent(n / rows.length);
  if (rows.length < 5) return out;
  for (const field of [(r: Request) => r.store, (r: Request) => r.product]) {
    const mine = parts(rows, field), total = new Map(parts(all, field).map((p) => [p.name, p.n])), top = mine[0];
    if (!top || mine.length < 2) continue;
    out.push(`${top.name} has the most: ${int(top.n)} of ${int(rows.length)} (${share(top.n)}).`);
    const odd = mine.map((p) => ({ ...p, usual: (total.get(p.name) ?? p.n) / all.length })).filter((p) => p.n >= 5 && p.n / rows.length >= Math.max(0.1, p.usual * 1.5)).sort((a, b) => b.n / rows.length - b.usual - (a.n / rows.length - a.usual))[0];
    if (odd && rows.length < all.length) out.push(`${odd.name} stands out: ${share(odd.n)} of these, but ${percent(odd.usual)} of all ${what}.`);
  }
  const busy = peak(rows);
  if (busy && busy.n / rows.length >= 0.25) out.push(`${share(busy.n)} came between ${hourName(busy.from)} and ${hourName(busy.from + 3)}.`);
  const both = count(rows);
  if (both.answered && both.missed) {
    const worst = parts(rows, (r) => r.store).filter((p) => p.n >= 10 && p.answered / p.n < both.rate! - 0.1).sort((a, b) => a.answered / a.n - b.answered / b.n)[0];
    if (worst) out.push(`${worst.name} is the weakest store here: ${percent(worst.answered / worst.n)}, against ${percent(both.rate)} overall.`);
  }
  const keen = rows.filter((r) => r.taps >= 3).length;
  if (keen && !both.answered) out.push(`In ${int(keen)} of them the person tapped 3 or more times, so they really wanted to talk.`);
  return out;
}

/** What to do about each reason, in one line. */
export const ADVICE: Record<string, string> = {
  [NOT_ASSIGNED]: "Nobody is set to take these calls. Assign an expert to the stores below.",
  [NO_EXPERT]: "Every expert was offline. Keep one person online in the busiest hours below.",
  "Nobody answered": "It rang and nobody picked up. Check who was on duty in the busiest hours below.",
  "Left before an answer": "The shopper left before anyone picked up. Pick up faster, and call these people back. The Cockpit does not save how long they waited.",
  "Waited too long in line": "Every expert was busy. Add a second person in the busiest hours below.",
  "Store was closed": "They called outside store hours. Offer a booked call, or stay open in the busiest hours below.",
};

/** Answered calls and bookings, shaped like requests so the same panel can break them down. */
export const callRows = (calls: Call[]): Request[] => calls.map((c) => ({ id: c.id, phone: c.phone, product: c.product, store: c.store, first: c.at, last: c.at, taps: 1, answered: isAnswered(c), reason: isAnswered(c) ? "" : why(c), expert: c.expert, outcome: c.outcome, seconds: c.seconds }));
export const bookingRows = (list: Booking[]): Request[] => list.map((b, i) => ({ id: `b${i}:${b.phone}:${b.at}`, phone: b.phone, product: b.product, store: b.store, first: b.at, last: b.at, taps: 1, answered: b.status === "Done", reason: b.status === "Done" ? "" : b.status, expert: b.expert, outcome: "", seconds: 0 }));
