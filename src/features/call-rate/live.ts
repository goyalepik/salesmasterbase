// Calls after the last Cockpit read, taken from PostHog so the page stays up to date by itself.
// PostHog sees about 9 in 10 of the Cockpit's calls. It has no expert names, call results or booked slots, and a phone number only for some shoppers.
import { sql, type Query } from "@/features/posthog/queries";
import type { Call } from "./domain";
import { NO_NUMBER } from "./domain";

const EVENTS = ["el_call_started", "el_expert_joined", "el_call_ended", "el_seller_call_unanswered", "el_cx_call_cancelled", "el_cx_queue_left", "el_cx_call_failed"];
const did = (...events: string[]) => `countIf(event IN (${events.map((e) => `'${e}'`).join(", ")})) > 0`;
const text = (name: string) => `max(coalesce(toString(properties.${name}), ''))`;

/** One row per call that reached a store, from this moment (milliseconds) on. */
export const liveCallsSql = (from: number): Query => sql(`SELECT toString(properties.call_id) AS id, toUnixTimestamp(min(timestamp)) AS at, ${text("seller_name")}, ${text("store_name")}, ${text("store_slug")}, ${text("product_name")},
  max(coalesce(toString(person.properties.phone), '')), toString(max(person_id)), ${did("el_expert_joined")}, ${did("el_call_ended")}, max(coalesce(toFloat(properties.call_duration_seconds), 0)),
  maxIf(coalesce(toString(properties.reason), ''), event = 'el_seller_call_unanswered'), ${did("el_cx_call_failed")}
FROM events
WHERE event IN (${EVENTS.map((e) => `'${e}'`).join(", ")}) AND timestamp > fromUnixTimestamp(${Math.floor(from / 1000) - 3600}) AND notEmpty(coalesce(toString(properties.call_id), ''))
GROUP BY id HAVING at > ${Math.floor(from / 1000)} ORDER BY at LIMIT 50000`);

/** The Cockpit's words for PostHog's reasons. */
const MISSED: Record<string, string> = { no_agent_online: "No expert online", ring_timeout: "Nobody answered", queue_timeout: "Waited too long in line", closed: "Store was closed", team_has_no_agents: "Pod had no experts", no_team: "Pod had no experts" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** PostHog names the chain ("Curioso Store") and keeps the branch only in the web address ("curioso-store-kormangala-store"). The Cockpit names the branch. */
export function branch(name: string, address: string): string {
  const chain = slug(name), rest = chain && address.startsWith(`${chain}-`) ? address.slice(chain.length + 1) : "";
  return rest ? rest.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : name.trim();
}

/** Sellers with one store are spelled differently in PostHog: use the name the Cockpit list already has. */
export function sameNames(live: Call[], old: Call[]): Call[] {
  const stores = new Map<string, Set<string>>();
  for (const c of old) stores.set(slug(c.seller), (stores.get(slug(c.seller)) ?? new Set()).add(c.store));
  return live.map((c) => { const own = stores.get(slug(c.seller)); return own?.size === 1 ? { ...c, store: [...own][0] } : c; });
}

/** A call may still be ringing for a few minutes: it is left out until it has an ending. */
const RINGING = 5 * 60_000;
export function readLiveCalls(results: unknown, now: number): Call[] {
  return (Array.isArray(results) ? (results as unknown[][]) : []).flatMap((r) => {
    const s = (i: number) => String(r[i] ?? "").trim(), yes = (i: number) => r[i] === true || Number(r[i]) === 1;
    const at = Number(r[1]) * 1000, joined = yes(8) || yes(9), why = s(11), digits = s(6).replace(/\D/g, "").slice(-10);
    if (!s(0) || !Number.isFinite(at) || (!joined && !why && now - at < RINGING)) return [];
    return [{
      id: `ph:${s(0)}`, at, seller: s(2), store: branch(s(3), s(4)), product: s(5), phone: digits.length === 10 ? `+91${digits}` : `${NO_NUMBER}${s(7)}`, expert: "", outcome: "", seconds: Number(r[10]) || 0,
      status: joined ? "Answered" : why ? "Missed" : yes(12) ? "Failed" : "Left before an answer", reason: joined ? "" : why ? MISSED[why] ?? "Nobody answered" : "",
    }];
  });
}
