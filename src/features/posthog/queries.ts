// The questions we ask PostHog. Funnels and day counts use PostHog's own insight engine, so the numbers are the
// ones PostHog shows. Every question also gives a link that opens the same question inside PostHog.
// Counts of people only: never names, phone numbers or addresses.

export const VISIT = "$pageview";
export const LANDING = "landing_page_view";
export const PRODUCT = ["product_page_viewed", "el_product_viewed"];
/** EPIK Live "Buy now" skips the bag, so it counts as adding to cart. */
export const CART = ["add_to_cart", "el_buy_now_clicked"];
export const BOUGHT = ["payment_completed", "el_payment_completed"];

/** IST days, both included, as PostHog's date picker takes them. */
export type Days = { from: string; to: string };
type Step = Record<string, unknown>;
export type Query = Record<string, unknown> & { kind: string };

const list = (events: string[]) => events.map((e) => `'${e}'`).join(", ");
const is = (events: string[]) => `event IN (${list(events)})`;
const one = (event: string, name: string, properties: unknown[] = []): Step => ({ kind: "EventsNode", event, name: event, custom_name: name, properties });
const either = (events: string[], name: string): Step => ({ kind: "EventsNode", event: null, custom_name: name, properties: [{ type: "hogql", key: is(events) }] });

const cart = either(CART, "Added to cart");
const bought = either(BOUGHT, "Bought");

/**
 * Dates are plain days on purpose: with explicitDate PostHog reads the last day as midnight and drops all of it.
 * PostHog's standard funnel: steps in this order, finished within 14 days, each person counted once.
 */
function funnel(days: Days, series: Step[], breakdown?: string): Query {
  return {
    kind: "FunnelsQuery", series, dateRange: { date_from: days.from, date_to: days.to },
    funnelsFilter: { funnelVizType: "steps", funnelOrderType: "ordered", funnelWindowInterval: 14, funnelWindowIntervalUnit: "day" },
    ...(breakdown ? { breakdownFilter: { breakdown, breakdown_type: "event" } } : {}),
  };
}

export const mainFunnel = (d: Days) => funnel(d, [one(VISIT, "Visited"), cart, bought]);
/** Page views carry no source or device, so these two start at the landing event, which does. */
export const sourceFunnel = (d: Days) => funnel(d, [one(LANDING, "Visited"), cart, bought], "traffic_source");
export const deviceFunnel = (d: Days) => funnel(d, [one(LANDING, "Visited"), cart, bought], "device_type");
export const checkoutFunnel = (d: Days) => funnel(d, [one("el_buy_now_clicked", "Tapped Buy now"), one("el_checkout_started", "Opened checkout"), one("el_checkout_pay_clicked", "Pressed pay"), one("el_payment_completed", "Paid")]);
export const callFunnel = (d: Days) => funnel(d, [one("el_cx_call_requested", "Tapped call"), one("el_call_started", "It rang"), one("el_call_ended", "Answered")]);
export const loginFunnel = (d: Days) => funnel(d, [one("el_cx_call_blocked", "Asked to log in", [{ type: "event", key: "reason", value: ["sign_in"], operator: "exact" }]), one("el_call_started", "It rang")]);
export const callerFunnel = (d: Days) => funnel(d, [one("el_call_ended", "Had a call"), bought]);

export const dailyTrend = (d: Days): Query => ({
  kind: "TrendsQuery", interval: "day", dateRange: { date_from: d.from, date_to: d.to },
  series: [one(VISIT, "Visited"), cart].map((s) => ({ ...s, math: "dau" })), trendsFilter: { display: "ActionsLineGraph" },
});

/** The same IST days for SQL. */
const during = (d: Days) => `toDate(toTimeZone(timestamp, 'Asia/Kolkata')) BETWEEN toDate('${d.from}') AND toDate('${d.to}') AND timestamp >= toDateTime('${d.from} 00:00:00', 'Asia/Kolkata')`;
const sql = (query: string): Query => ({ kind: "HogQLQuery", query });

/** Per product: people who opened it, and how many of those same people added it. */
export const productSql = (d: Days) => sql(`SELECT name, countIf(views > 0) AS opened, countIf(views > 0 AND carts > 0) AS added
FROM (
  SELECT person_id, toString(properties.product_name) AS name, countIf(${is(PRODUCT)}) AS views, countIf(${is(CART)}) AS carts
  FROM events
  WHERE ${is([...PRODUCT, ...CART])} AND ${during(d)} AND notEmpty(toString(properties.product_name))
  GROUP BY person_id, name
)
GROUP BY name ORDER BY opened DESC, name LIMIT 100`);

/** People who pressed search with these words, and people who saw "no results" for the same words. */
export const searchSql = (d: Days) => sql(`SELECT lower(trim(toString(properties.search_query))) AS words,
  uniqExactIf(person_id, event = 'search_submitted') AS searched, uniqExactIf(person_id, event = 'search_no_results') AS saw_nothing
FROM events
WHERE event IN ('search_submitted', 'search_no_results') AND ${during(d)} AND notEmpty(toString(properties.search_query))
GROUP BY words HAVING searched > 0 ORDER BY searched DESC, words LIMIT 5000`);

/** How calls and payments ended, with the reason the site saved. */
export const outcomeSql = (d: Days) => sql(`SELECT event, coalesce(toString(properties.reason), toString(properties.failure_reason), '') AS why,
  count() AS times, uniqExact(person_id) AS people, median(toFloat(properties.call_duration_seconds)) AS seconds, avg(toFloat(properties.stars)) AS stars
FROM events
WHERE ${is(["el_cx_call_blocked", "el_seller_nobody_free", "el_seller_call_unanswered", "el_call_ended", "el_cx_call_reviewed", "payment_failed", "el_payment_failed"])} AND ${during(d)}
GROUP BY event, why ORDER BY times DESC, event, why LIMIT 500`);

/** Opens this exact question in PostHog (the person needs their own PostHog login). */
export function posthogLink(host: string, project: string, query: Query): string {
  const base = `${host}/project/${encodeURIComponent(project)}`;
  return query.kind === "HogQLQuery"
    ? `${base}/sql?open_query=${encodeURIComponent(String(query.query))}`
    : `${base}/insights/new#q=${encodeURIComponent(JSON.stringify({ kind: "InsightVizNode", source: query }))}`;
}
