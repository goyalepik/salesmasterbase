import assert from "node:assert/strict";
import test from "node:test";
import { comparable, dropInsights, duration, foundNothing, fullDays, lastWeek, hidePersonal, lookedNotAdded, lost, pct, readDaily, readOutcomes, readPeriod, readProducts, readSearches, readSplits, readSteps, voiceInsights, type Analysis } from "../src/features/posthog/domain";
import { drillLines, readDrill, whereFor, type Look } from "../src/features/posthog/drill";
import { apart, luck, readWhy, type Answers } from "../src/features/posthog/why";
import * as q from "../src/features/posthog/queries";

const d = { from: "2026-12-01", to: "2026-12-07" };
const steps = (counts: number[]) => readSteps(counts.map((count) => ({ count, median_conversion_time: 60 })), counts.map((_, i) => `Step ${i}`));
const split = (name: string, counts: number[]) => counts.map((count) => ({ count, breakdown_value: [name] }));
const analysis = (over: Partial<Analysis> = {}): Analysis => ({
  main: steps([10000, 500, 60]), before: steps([9000, 900, 80]), sources: readSplits([split("paid_ad", [9000, 400, 30]), split("organic_search", [1000, 100, 30])]),
  devices: readSplits([split("mobile", [9000, 420, 30]), split("desktop", [1000, 80, 30])]), checkout: steps([400, 300, 200, 20]), calls: steps([300, 100, 60]), login: steps([200, 40]), callers: steps([60, 6]),
  daily: [], products: readProducts([["Good", 1000, 100], ["Poor", 1000, 5]]), searches: readSearches([["tv", 50, 0], ["ps5", 40, 60]]), outcomes: readOutcomes([["el_seller_nobody_free", "", 12, 10, null, null]]), links: {} as Analysis["links"], ...over,
});

test("funnel steps keep PostHog's counts and names, and an empty answer is zeros", () => {
  assert.deepEqual(readSteps([{ count: 10, median_conversion_time: null }, { count: 4, median_conversion_time: 90 }], ["A", "B"]), [{ label: "A", people: 10, seconds: null }, { label: "B", people: 4, seconds: 90 }]);
  assert.deepEqual(readSteps([], ["A", "B"]).map((s) => s.people), [0, 0]);
});

test("splits read PostHog's breakdown and name the unknown ones", () => {
  assert.deepEqual(readSplits([split("$$_posthog_breakdown_null_$$", [5, 1, 0]), split("paid_ad", [50, 10, 1])]), [{ name: "Paid ads", raw: "paid_ad", visited: 50, carted: 10, bought: 1 }, { name: "Not known", visited: 5, carted: 1, bought: 0 }]);
});

test("findings use the numbers on the page and never print a broken one", () => {
  const drop = dropInsights(analysis()), voice = voiceInsights(analysis());
  assert.equal(drop.length, 6);
  assert.equal(voice.length, 6);
  assert.match(drop[0], /^9,500 of 10,000/);
  assert.match(drop[1], /down: 5\.0% of visitors, 10% in the period before/);
  assert.match(drop[2], /200 people pressed pay and PostHog saw 20 pay\. The other 180/);
  assert.match(drop[4], /9\.0 times/);
  assert.match(voice[3], /200 people were asked to log in before a call\. For 160/);
  for (const l of [...drop, ...voice]) assert.doesNotMatch(l, /NaN|undefined|Infinity|null/);
});

test("an empty period gives no findings", () => {
  const none = analysis({ main: steps([0, 0, 0]), before: steps([0, 0, 0]), sources: [], devices: [], checkout: steps([0, 0, 0, 0]), calls: steps([0, 0, 0]), login: steps([0, 0]), callers: steps([0, 0]), products: [], searches: [], outcomes: readOutcomes([]) });
  assert.deepEqual([...dropInsights(none), ...voiceInsights(none)], []);
});

test("no comparison with days before PostHog was collecting", () => {
  assert.equal(comparable(1000, 10), false);
  assert.ok(!dropInsights(analysis({ before: steps([10, 5, 0]) })).some((l) => l.includes("period before")));
});

test("shares are honest at the edges", () => {
  assert.equal(lost(30596, 181), "99.4%");
  assert.equal(lost(100000, 1), "99.9%");
  assert.equal(lost(10, 0), "100%");
  assert.equal(lost(0, 0), "–");
  assert.equal(pct(null), "–");
  assert.equal(duration(270), "4.5 min");
});

test("phone numbers and emails in search words are never shown", () => {
  assert.equal(hidePersonal("call 90000 12345 now"), "call [number] now");
  assert.deepEqual(readSearches([["+91 9000012345", 3, 0], ["a@b.com", 2, 0], ["iphone 17", 5, 1]]), [{ words: "iphone 17", people: 5, nothing: 1 }]);
});

test("product and search lists leave out good, tiny and one-off rows", () => {
  assert.deepEqual(lookedNotAdded(readProducts([["Good", 1000, 100], ["Poor", 1000, 5], ["Tiny", 20, 0]])).map((p) => p.name), ["Poor"]);
  assert.deepEqual(foundNothing(readSearches([["ps5", 40, 60], ["ps", 1, 90], ["tv", 50, 1]])).map((s) => s.words), ["ps5"]);
});

test("same failure reason from two events is one row", () => {
  assert.deepEqual(readOutcomes([["payment_failed", "Card declined.", 2, 2, null, null], ["el_payment_failed", "Card declined", 3, 3, null, null]]).payWhy, [{ label: "Card declined", times: 5, raw: ["Card declined.", "Card declined"] }]);
});

test("days line up with their counts", () => {
  assert.deepEqual(readDaily([{ days: ["2026-12-01", "2026-12-02"], data: [10, 20] }, { days: ["2026-12-01", "2026-12-02"], data: [1, 2] }])[1], { day: "2026-12-02", visited: 20, carted: 2 });
});

test("the period ends on the last full IST day, and the one before touches it", () => {
  assert.deepEqual(fullDays(30, new Date("2026-12-23T10:00:00Z")), { from: "2026-11-23", to: "2026-12-22" });
  assert.deepEqual(fullDays(30, new Date("2026-12-23T10:00:00Z"), 1), { from: "2026-10-24", to: "2026-11-22" });
  // 00:30 IST on 23 Dec is still 22 Dec in UTC.
  assert.deepEqual(fullDays(7, new Date("2026-12-22T19:00:00Z")), { from: "2026-12-16", to: "2026-12-22" });
});

test("questions never ask for customer details, and links carry the same question", () => {
  const all = [q.mainFunnel(d), q.sourceFunnel(d), q.deviceFunnel(d), q.checkoutFunnel(d), q.callFunnel(d), q.loginFunnel(d), q.callerFunnel(d), q.dailyTrend(d), q.productSql(d), q.searchSql(d), q.outcomeSql(d)];
  for (const query of all) assert.doesNotMatch(JSON.stringify(query), /phone|email|address|customer/i);
  for (const query of all.filter((x) => x.kind === "HogQLQuery")) assert.match(String(query.query), /LIMIT \d+$/);
  const link = q.posthogLink("https://us.posthog.com", "1", q.mainFunnel(d));
  assert.deepEqual(JSON.parse(decodeURIComponent(link.split("#q=")[1])).source, q.mainFunnel(d));
});

test("the last day is counted in full: no explicitDate, which would cut it at midnight", () => {
  for (const query of [q.mainFunnel(d), q.dailyTrend(d)]) assert.deepEqual(query.dateRange, { date_from: "2026-12-01", date_to: "2026-12-07" });
});

test("the last week is compared with the days before it, only when there are enough days", () => {
  const days = Array.from({ length: 28 }, (_, i) => ({ day: `d${i}`, visited: 100, carted: i >= 21 ? 10 : 4 }));
  const week = lastWeek(days)!;
  assert.equal(week.last.toFixed(3), "0.100");
  assert.equal(week.earlier.toFixed(3), "0.040");
  assert.equal(lastWeek(days.slice(0, 7)), null);
  assert.match(dropInsights(analysis({ daily: days }))[1], /The last 7 days are better: 10% a day, against 4\.0%/);
});

test("only known periods are used", () => {
  assert.equal(readPeriod("7"), 7);
  assert.equal(readPeriod("7; drop"), 30);
});

test("a tap asks only about things on the page, and typed words travel apart from the question", () => {
  const a = analysis({ searches: readSearches([["o'brien tv", 5, 6]]), outcomes: readOutcomes([["el_cx_call_blocked", "sign_in", 9, 8, null, null]]), daily: [{ day: "2026-12-03", visited: 9, carted: 1 }] });
  const ok: Look[] = [{ kind: "call", key: "Asked to log in first" }, { kind: "search", key: "o'brien tv" }, { kind: "product", key: "Good" }, { kind: "source", key: "Paid ads" }, { kind: "device", key: "Mobile" }, { kind: "day", key: "2026-12-03" }, { kind: "did", key: "main", step: 2 }, { kind: "left", key: "checkout", step: 2 }];
  for (const look of ok) {
    const found = whereFor(look, a, d)!; assert.ok(found, JSON.stringify(look));
    for (const query of [q.drillSql(found.days, found.where), q.openedSql(found.days, found.where)]) { assert.doesNotMatch(String(query.query), /brien|phone|email|address|customer/i); assert.match(String(query.query), /LIMIT \d+$/); }
  }
  assert.deepEqual(whereFor(ok[0], a, d)!.where.values, { reasons: ["sign_in"] });
  assert.deepEqual(whereFor(ok[5], a, d)!.days, { from: "2026-12-03", to: "2026-12-03" });
  const bad = [{ kind: "search", key: "x' OR 1=1" }, { kind: "day", key: "2020-01-01" }, { kind: "left", key: "main", step: 2 }, { kind: "did", key: "constructor", step: 0 }, { kind: "zzz", key: "" }] as unknown as Look[];
  for (const look of bad) assert.equal(whereFor(look, a, d), null);
  const w = whereFor(ok[1], a, d)!, link = decodeURIComponent(q.posthogLink("https://us.posthog.com", "1", q.drillSql(w.days, w.where)));
  assert.ok(link.includes("'o\\'brien tv'"), "the link holds the words, escaped");
});

test("detail keeps PostHog's counts, all 24 hours, and says nothing broken", () => {
  const x = readDrill([["all", "all", 10, 20], ["hour", "20", 6, 12], ["hour", "9", 4, 8], ["store", "A", 7, 9], ["store", "B", 3, 3], ["source", "paid_ad", 8, 8]], [["Good", 5, 1]], { kind: "call", key: "Nobody was online" }, "l");
  assert.deepEqual([x.people, x.times, x.hours.length, x.hours[20].people, x.sources[0].name, x.opened[0].added], [10, 20, 24, 6, "Paid ads", 1]);
  assert.ok(x.advice); assert.ok(drillLines(x).includes("A is the top store, with 7 people (70%)."));
  for (const l of drillLines(x)) assert.doesNotMatch(l, /NaN|undefined|Infinity|null/);
  assert.deepEqual(drillLines(readDrill([], [], { kind: "pay", key: "x" }, "l")), []);
});

const answers = (over: Partial<Answers> = {}): Answers => ({
  furthest: [["none", "false", "true", 20], ["number", "true", "false", 5000], ["code", "false", "false", 600], ["checkout", "true", "false", 3000], ["checkout", "false", "true", 200], ["address", "true", "false", 500], ["pay", "true", "false", 2000], ["pay", "false", "true", 300], ["paid", "false", "false", 100]],
  numberBox: [[4, 900]], address: [["true", 6000, 2700, 850, 1200, 500], ["false", 3400, 2000, 200, 400, 100]],
  change: [["true", 0, 2046, 1033], ["true", 1, 2586, 1135], ["false", 0, 1357, 744]],
  payment: [["true", 1, 0, 1, 0, 1400, 7], ["true", 1, 0, 1, 1, 600, 1], ["false", 1, 0, 1, 0, 400, 12], ["false", 0, 0, 0, 0, 500, 60], ["false", 0, 0, 0, 1, 200, 20], ["false", 0, 1, 1, 0, 400, 2]],
  landing: [["meta", 0, 140000, 59000, 17000], ["meta", 1, 35000, 4000, 40], ["google", 0, 300000, 110000, 12000]], homeAds: [["Brand film", 30000, 6]], idle: [[500000, 220000]],
  pace: [["fast", 9000, 54], ["middle", 10000, 78], ["slow", 2300, 48]], talk: [["false", 0, 8000, 97], ["false", 1, 190, 11]], noCall: [[7000, 6000]],
  speed: [["google", 0, 46000, 2400], ["google", 1, 6000, 320]], surprise: [[4000, 120]], soldOut: [[190000, 4700]], price: [[25, 19]], ...over,
});
const links = new Proxy({} as Record<keyof Answers, string>, { get: () => "https://example.test" });

test("people who tapped Buy now are each counted once, and the stops add up", () => {
  const w = readWhy(answers(), links);
  assert.equal(w.wanted, 11720);
  assert.equal(w.stops.reduce((t, s) => t + s.people, 0), w.wanted);
  assert.equal(w.paid, 100);
});

test("each reason carries its own proof, and no line prints a broken number", () => {
  const w = readWhy(answers(), links);
  assert.deepEqual(w.reasons.map((r) => r.id).sort(), ["address", "home", "idle", "inapp", "lakh", "number", "pace", "price", "talk"]);
  const inapp = w.reasons.find((r) => r.id === "inapp")!;
  assert.deepEqual(inapp.sides.map((s) => [s.part, s.whole]), [[8, 2000], [12, 400]], "only visitors from the same ads are compared");
  assert.match(inapp.more[0], /about 52 more buyers/);
  assert.match(w.reasons.find((r) => r.id === "address")!.more[0], /50% saved an address in the 6 days before it, 44%/);
  assert.deepEqual(w.not.map((n) => n.title), ["Slow pages", "A higher price at checkout", "Sold out products", "EMI itself"]);
  assert.doesNotMatch(JSON.stringify(w), /NaN|undefined|Infinity/);
});

test("a reason disappears when the numbers stop supporting it", () => {
  const same = readWhy(answers({ payment: [["true", 1, 0, 1, 0, 1000, 30], ["false", 1, 0, 1, 1, 1000, 30], ["false", 0, 1, 1, 1, 200, 2]], price: [[25, 13]], speed: [["google", 0, 46000, 2400], ["google", 1, 6000, 150]] }), links);
  for (const id of ["inapp", "lakh", "price"]) assert.ok(!same.reasons.some((r) => r.id === id), id);
  assert.ok(!same.not.some((n) => n.title === "Slow pages"));
  const empty = readWhy(Object.fromEntries(Object.keys(answers()).map((k) => [k, []])) as unknown as Answers, links);
  assert.deepEqual([empty.reasons, empty.not, empty.short], [[], [], []]);
});

test("luck and gaps are worked out properly", () => {
  assert.equal(luck(2, 2), 0.25);
  assert.ok(luck(19, 25) < 0.01 && luck(13, 25) > 0.4);
  assert.equal(apart({ label: "", part: 1, whole: 10 }, { label: "", part: 9, whole: 10 }), 0, "too few people to say");
  assert.ok(apart({ label: "", part: 12, whole: 400 }, { label: "", part: 8, whole: 2000 }) > 3);
});
