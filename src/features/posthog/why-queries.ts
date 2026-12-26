// What "Why they leave" asks PostHog. Each question looks at one person at a time and then counts people, so a person who taps ten times counts once.
// Counts only: never names, phone numbers or addresses.
import { CART, LANDING, PRODUCT, during, is, sql, type Days, type Query } from "./queries";

const FROM_META = "IN ('QF', 'fb', 'ig', 'facebook')";
/** 'true' inside Instagram or Facebook, 'false' in a normal browser, 'app' in the EPIK app. */
const browserAt = (event: string) => `argMinIf(coalesce(toString(properties.is_in_app_browser), 'app'), timestamp, event = '${event}')`;
const metaPerson = `argMinIf(toString(properties.utm_source), timestamp, event = '${LANDING}') ${FROM_META}`;
const has = (...events: string[]) => `countIf(${is(events)}) > 0`;
const ADDRESS = ["el_checkout_address_added", "el_checkout_address_selected"];
const tapped = (text: string) => `countIf(event = '$autocapture' AND toString(properties.$el_text) = '${text}') > 0`;
const only = (events: string[], d: Days) => `FROM events WHERE ${is(events)} AND ${during(d)} GROUP BY person_id`;

/** The furthest step each person who tapped Buy now reached. */
export const furthestSql = (d: Days): Query => sql(`SELECT step, browser, logged_in, count() AS people FROM (
  SELECT person_id, ${browserAt("el_buy_now_clicked")} AS browser, argMinIf(toString(properties.logged_in), timestamp, event = 'el_buy_now_clicked') AS logged_in,
    multiIf(${has("el_payment_completed")}, 'paid', ${has("el_checkout_pay_clicked")}, 'pay', ${has(...ADDRESS)}, 'address', ${has("el_checkout_started")}, 'checkout', ${has("el_login_otp_sent")}, 'code', ${has("el_login_started")}, 'number', 'none') AS step
  ${only(["el_buy_now_clicked", "el_payment_completed", "el_checkout_pay_clicked", ...ADDRESS, "el_checkout_started", "el_login_otp_sent", "el_login_started"], d)} HAVING ${has("el_buy_now_clicked")}
) GROUP BY step, browser, logged_in LIMIT 500`);

/** How long the phone number box stays open before it is closed. */
export const numberBoxSql = (d: Days): Query => sql(`SELECT median(seconds), count() FROM (
  SELECT event, dateDiff('second', timestamp, leadInFrame(timestamp) OVER w) AS seconds, leadInFrame(event) OVER w AS next
  FROM events WHERE ${is(["el_login_started", "el_login_closed", "el_login_otp_sent"])} AND properties.source = 'el_buy_now' AND ${during(d)}
  WINDOW w AS (PARTITION BY person_id ORDER BY timestamp ROWS BETWEEN CURRENT ROW AND 1 FOLLOWING)
) WHERE event = 'el_login_started' AND next = 'el_login_closed'`);

/** At checkout: who saved an address, who pressed Place Order without one, who tried "Use my current location". */
export const addressSql = (d: Days): Query => sql(`SELECT browser, count() AS people, countIf(saved), countIf(place AND NOT saved), countIf(located), countIf(located AND NOT saved) FROM (
  SELECT person_id, ${browserAt("el_checkout_started")} AS browser, ${has(...ADDRESS)} AS saved, ${tapped("Place Order")} AS place, ${tapped("Use my current location")} AS located
  ${only(["el_checkout_started", "$autocapture", ...ADDRESS], d)} HAVING ${has("el_checkout_started")}
) GROUP BY browser LIMIT 10`);

/**
 * The checkout changed on 19 Dec 2026 at 5:40 pm: "Place Order" and "Use my current location" were first tapped then.
 * Address saving in the six days before and after, by browser. These days are fixed, whatever period is picked.
 */
export const checkoutChangeSql = (): Query => sql(`SELECT browser, first >= toDateTime('2026-12-19 17:40:00', 'Asia/Kolkata') AS after, count() AS people, countIf(saved) FROM (
  SELECT person_id, ${browserAt("el_checkout_started")} AS browser, minIf(timestamp, event = 'el_checkout_started') AS first, ${has(...ADDRESS)} AS saved
  ${only(["el_checkout_started", ...ADDRESS], { from: "2026-11-26", to: "2026-12-25" })}
  HAVING ${has("el_checkout_started")} AND first >= toDateTime('2026-12-13 17:40:00', 'Asia/Kolkata') AND first < toDateTime('2026-12-25 17:40:00', 'Asia/Kolkata')
) GROUP BY browser, after LIMIT 10`);

/** Everybody sent to the payment page: where they were, how much, EMI or not, and whether the money arrived (EPIK's server says so). */
export const paymentSql = (d: Days): Query => sql(`SELECT browser, meta, lakh, big, emi, count() AS people, countIf(paid) AS paid FROM (
  SELECT person_id, ${browserAt("el_payment_redirected")} AS browser, ${metaPerson} AS meta, argMinIf(toFloat(properties.total_amount), timestamp, event = 'el_payment_redirected') AS amount,
    amount > 100000 AS lakh, amount >= 60000 AS big, argMinIf(coalesce(toString(properties.payment_method), ''), timestamp, event = 'el_payment_redirected') = 'snapmint_emi' AS emi, ${has("el_payment_completed")} AS paid
  ${only([LANDING, "el_payment_redirected", "el_payment_completed"], d)} HAVING ${has("el_payment_redirected")}
) GROUP BY browser, meta, lakh, big, emi LIMIT 200`);

/** Where a visitor first landed, from which ads, and whether they tapped anything or added to cart. */
export const landingSql = (d: Days): Query => sql(`SELECT source, home, count() AS people, countIf(tapped) AS tapped, countIf(added) AS added FROM (
  SELECT person_id, multiIf(${metaPerson}, 'meta', argMinIf(toString(properties.utm_source), timestamp, event = '${LANDING}') = 'google', 'google', 'other') AS source,
    argMinIf(path(toString(properties.landing_url)), timestamp, event = '${LANDING}') IN ('/', '') AS home, ${has("$autocapture")} AS tapped, ${has(...CART)} AS added
  ${only([LANDING, "$autocapture", ...CART], d)} HAVING ${has(LANDING)}
) GROUP BY source, home LIMIT 10`);

/** The Instagram and Facebook campaigns that open the homepage. */
export const homeAdsSql = (d: Days): Query => sql(`SELECT campaign, count() AS people, countIf(added) AS added FROM (
  SELECT person_id, argMinIf(toString(properties.utm_campaign), timestamp, event = '${LANDING}') AS campaign, argMinIf(path(toString(properties.landing_url)), timestamp, event = '${LANDING}') AS page, ${metaPerson} AS meta, ${has(...CART)} AS added
  ${only([LANDING, ...CART], d)} HAVING ${has(LANDING)} AND meta AND page IN ('/', '')
) GROUP BY campaign ORDER BY people DESC LIMIT 5`);

/** Visitors who opened one page, tapped nothing and scrolled less than half of it. */
export const idleSql = (d: Days): Query => sql(`SELECT count(), countIf(views = 1 AND taps = 0 AND scrolls = 0) FROM (
  SELECT person_id, countIf(event = '$pageview') AS views, countIf(event = '$autocapture') AS taps, countIf(event = 'page_scrolled') AS scrolls ${only(["$pageview", "$autocapture", "page_scrolled"], d)} HAVING views > 0
)`);

/** How long after first seeing a product they tapped Buy now, and who paid in the end. */
export const paceSql = (d: Days): Query => sql(`SELECT multiIf(seconds < 30, 'fast', seconds < 600, 'middle', 'slow') AS pace, count() AS people, countIf(paid) AS paid FROM (
  SELECT person_id, dateDiff('second', minIf(timestamp, event = 'el_product_viewed'), minIf(timestamp, event = 'el_buy_now_clicked')) AS seconds, ${has("el_payment_completed")} AS paid
  ${only(["el_product_viewed", "el_buy_now_clicked", "el_payment_completed"], d)} HAVING ${has("el_product_viewed")} AND ${has("el_buy_now_clicked")} AND seconds >= 0
) GROUP BY pace LIMIT 5`);

/** People who tapped Buy now, with and without a call before paying. */
export const talkSql = (d: Days): Query => sql(`SELECT browser, talked, count() AS people, countIf(paid) AS paid FROM (
  SELECT person_id, ${browserAt("el_buy_now_clicked")} AS browser, ${has("el_payment_completed")} AS paid,
    ${has("el_call_ended")} AND (NOT paid OR minIf(timestamp, event = 'el_call_ended') < minIf(timestamp, event = 'el_payment_completed')) AS talked
  ${only(["el_buy_now_clicked", "el_call_ended", "el_payment_completed"], d)} HAVING ${has("el_buy_now_clicked")}
) GROUP BY browser, talked LIMIT 10`);
/** People who asked for a call and never had one. */
export const noCallSql = (d: Days): Query => sql(`SELECT count(), countIf(NOT talked) FROM (SELECT person_id, ${has("el_call_ended")} AS talked ${only(["el_cx_call_requested", "el_call_ended"], d)} HAVING ${has("el_cx_call_requested")})`);

/** Page speed against adding to cart, Google and Meta visitors apart because they behave differently. */
export const speedSql = (d: Days): Query => sql(`SELECT source, slow, count() AS people, countIf(added) AS added FROM (
  SELECT person_id, if(${metaPerson}, 'meta', 'google') AS source, argMinIf(toFloat(properties.$web_vitals_LCP_value), timestamp, event = '$web_vitals' AND toFloat(properties.$web_vitals_LCP_value) > 0) AS ms, ms >= 4000 AS slow, ${has(...CART)} AS added
  ${only([LANDING, "$web_vitals", ...CART], d)} HAVING ms > 0 AND (slow OR ms < 2500) AND argMinIf(toString(properties.utm_source), timestamp, event = '${LANDING}') IN ('google', 'QF', 'fb', 'ig', 'facebook')
) GROUP BY source, slow LIMIT 5`);

/** The price on the product page against the amount when they pressed pay. */
export const surpriseSql = (d: Days): Query => sql(`SELECT count(), countIf(amount > price * 1.005) FROM (
  SELECT person_id, argMaxIf(toFloat(properties.product_price), timestamp, event = 'el_buy_now_clicked') AS price, argMaxIf(toFloat(properties.total_amount), timestamp, event = 'el_checkout_pay_clicked') AS amount
  ${only(["el_buy_now_clicked", "el_checkout_pay_clicked"], d)} HAVING price > 0 AND amount > 0
)`);
export const soldOutSql = (d: Days): Query => sql(`SELECT uniqExact(person_id), uniqExactIf(person_id, toString(properties.can_buy) = 'false') FROM events WHERE event = 'el_product_viewed' AND ${during(d)}`);

/** Products shown at more than one price on the same site: did the lower price get a bigger share of Buy now taps? */
export const priceSql = (d: Days): Query => sql(`SELECT count(), countIf(low.2 > high.2) FROM (
  SELECT product, site, argMin(tuple(price, share), price) AS low, argMax(tuple(price, share), price) AS high, count() AS prices FROM (
    SELECT product, site, price, countIf(added) / count() AS share, count() AS people FROM (
      SELECT person_id, arrayElement(splitByChar('/', path(toString(properties.$current_url))), 4) AS product, domain(toString(properties.$current_url)) AS site,
        argMinIf(toFloat(properties.product_price), timestamp, event = 'el_product_viewed') AS price, ${has("el_buy_now_clicked")} AS added
      FROM events WHERE ${is([PRODUCT[1], "el_buy_now_clicked"])} AND ${during(d)} GROUP BY person_id, product, site HAVING ${has("el_product_viewed")} AND price > 0 AND notEmpty(product)
    ) GROUP BY product, site, price HAVING people >= 300
  ) GROUP BY product, site HAVING prices > 1
)`);
