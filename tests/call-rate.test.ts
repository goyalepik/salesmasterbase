import assert from "node:assert/strict";
import { branch, readLiveCalls, sameNames } from "../src/features/call-rate/live";
import { callsCsv, callsWorkbook } from "../src/features/call-rate/export";
import test from "node:test";
import { hasNumber, phoneOf, ADVICE, bookingRows, byDay, callBacks, cell, count, experts, findings, groups, parts, peak, reasons, teamPhones, toRebook, toRequests, type Booking, type Call } from "../src/features/call-rate/domain";

const T = Date.parse("2026-12-23T10:00:00+05:30"), MIN = 60_000;
let n = 0;
const call = (phone: string, min: number, status: string, over: Partial<Call> = {}): Call => ({ id: `c${++n}`, at: T + min * MIN, seller: "S", store: "S", product: "Phone A", phone, expert: "", status, reason: status === "Missed" ? "Nobody answered" : "", outcome: "", seconds: 0, ...over });

test("many taps for one product are one request, and one answer makes it answered", () => {
  const rows = toRequests([...Array.from({ length: 12 }, (_, i) => call("1", i, "Missed")), call("1", 13, "Answered", { expert: "Asha", seconds: 90 })]);
  assert.equal(rows.length, 1); assert.equal(rows[0].taps, 13); assert.equal(rows[0].answered, true); assert.equal(rows[0].reason, ""); assert.equal(rows[0].expert, "Asha");
});

test("a new request starts after more than 30 quiet minutes, for another product, or from another person", () => {
  assert.equal(toRequests([call("1", 0, "Missed"), call("1", 30, "Missed")]).length, 1);
  assert.equal(toRequests([call("1", 0, "Missed"), call("1", 31, "Missed")]).length, 2);
  assert.equal(toRequests([call("1", 0, "Missed"), call("1", 1, "Missed", { product: "Phone B" }), call("2", 1, "Missed")]).length, 3);
});

test("the reason the team can fix wins, and rates add up", () => {
  const rows = toRequests([call("1", 0, "Left before an answer"), call("1", 1, "Missed", { reason: "No expert online" }), call("1", 2, "Missed"), call("2", 0, "Answered", { expert: "Asha" })]);
  assert.deepEqual(reasons(rows), [{ name: "No expert online", n: 1 }]);
  const c = count(rows); assert.deepEqual([c.requests, c.answered, c.missed, c.taps, c.people, c.rate], [2, 1, 1, 4, 2, 0.5]);
  const g = groups(rows, "product", new Set(["1"]))[0]; assert.deepEqual([g.noExpert, g.waiting, g.experts], [1, 1, ["Asha"]]);
});

test("call back only people nobody has spoken to since, most taps first", () => {
  const rows = toRequests([call("got", 0, "Missed"), call("got", 60, "Answered"), call("lost", 0, "Answered"), call("lost", 60, "Missed"), call("keen", 0, "Missed"), call("keen", 1, "Missed")]);
  const booked: Booking = { at: T + 999 * MIN, phone: "lost", name: "Ravi", store: "S", product: "", expert: "", status: "Booked" };
  const list = callBacks(rows, rows, [booked], T + 100 * MIN);
  assert.deepEqual(list.map((p) => [p.phone, p.taps, p.spokeBefore, p.name]), [["keen", 2, false, ""], ["lost", 1, true, "Ravi"]]);
  assert.equal(list[1].booking, booked);
  assert.equal(callBacks(rows, rows, [booked], T + 1000 * MIN)[1].booking, null, "a past booking is not a plan");
});

test("quiet days are kept, days are India time, and cells are safe in Excel", () => {
  const rows = toRequests([call("1", 0, "Missed"), call("1", 2 * 1440, "Answered"), call("2", 14 * 60, "Missed")]);
  assert.deepEqual(byDay(rows).map((d) => [d.key, d.answered, d.missed]), [["2026-12-23", 0, 1], ["2026-12-24", 0, 1], ["2026-12-25", 1, 0]]);
  assert.equal(cell('=1+"2"'), `"'=1+""2"""`); assert.equal(cell(5), '"5"');
  assert.deepEqual(experts([call("1", 0, "Answered", { expert: "Asha", seconds: 10 }), call("1", 1, "Answered", { expert: "Asha", seconds: 50 })]), [{ name: "Asha", calls: 2, people: 1, seconds: 30, short: 1 }]);
});

test("numbers that call many stores or repeat one digit look like the team's", () => {
  const calls = [...["A", "B", "C", "D", "E"].map((store, i) => call("+919000012345", i, "Answered", { store })), ...["A", "B"].map((store, i) => call("+919000054321", i, "Missed", { store })), call("+917777777777", 0, "Missed")];
  assert.deepEqual(teamPhones(calls).map((t) => t.phone), ["+919000012345", "+917777777777"]);
  assert.equal(toRequests([call("1", 0, "Missed", { reason: "Pod had no experts" })])[0].reason, "No expert assigned");
});

test("rebook only missed bookings with no answered call since and no new slot", () => {
  const book = (phone: string, min: number, status: string): Booking => ({ at: T + min * MIN, phone, name: "", store: "S", product: "", expert: "", status });
  const list = [book("a", 0, "Missed"), book("a", 60, "Missed"), book("b", 0, "Missed"), book("c", 0, "Missed"), book("c", 9999, "Booked"), book("d", 0, "Done")];
  const rows = toRequests([call("b", 10, "Answered"), call("a", -300, "Answered")]);
  assert.deepEqual(toRebook(list, rows, list, T + 120 * MIN).map((r) => [r.phone, r.slots.length]), [["a", 2]]);
});

test("a group of requests breaks down into parts that add up, with its busiest hours", () => {
  const rows = toRequests([...Array.from({ length: 6 }, (_, i) => call(`a${i}`, i, "Missed", { store: "North" })), call("b", 0, "Answered", { store: "South", product: "" })]);
  assert.deepEqual(parts(rows, (r) => r.store), [{ name: "North", n: 6, answered: 0, missed: 6 }, { name: "South", n: 1, answered: 1, missed: 0 }]);
  assert.equal(parts(rows, (r) => r.product).reduce((t, p) => t + p.n, 0), 6, "a request with no product is left out");
  const best = peak(rows)!; assert.equal(best.n, 7); assert.ok(best.from <= 10 && best.from + 3 > 10); assert.equal(peak([]), null);
});

test("findings name what stands out and stay quiet for tiny groups", () => {
  const all = toRequests([...Array.from({ length: 8 }, (_, i) => call(`n${i}`, i, "Missed", { store: "North" })), ...Array.from({ length: 2 }, (_, i) => call(`m${i}`, i, "Missed", { store: "South" })), ...Array.from({ length: 30 }, (_, i) => call(`s${i}`, i, "Answered", { store: "South" }))]);
  const lines = findings(all.filter((r) => !r.answered), all);
  assert.ok(lines.includes("North has the most: 8 of 10 (80%)."));
  assert.ok(lines.includes("North stands out: 80% of these, but 20% of all requests."));
  assert.deepEqual(findings(all.slice(0, 4), all), []);
  for (const l of findings(all, all)) assert.doesNotMatch(l, /NaN|undefined|Infinity|null/);
  for (const reason of ["No expert online", "Nobody answered", "Left before an answer", "Store was closed", "Waited too long in line", "No expert assigned"]) assert.ok(ADVICE[reason]);
});

test("booked calls read as took place or missed", () => {
  const b = (status: string): Booking => ({ at: T, phone: "1", name: "", store: "S", product: "", expert: "Asha", status });
  assert.deepEqual(bookingRows([b("Done"), b("Missed"), b("Cancelled")]).map((r) => [r.answered, r.reason]), [[true, ""], [false, "Missed"], [false, "Cancelled"]]);
});

test("live calls from PostHog read like Cockpit calls", () => {
  const at = T / 1000, row = (over: Record<number, unknown>) => Object.assign(["id", at, "Curioso Store", "Curioso Store", "curioso-store-kormangala-store", "Phone A", "9000000001", "person", 0, 0, 0, "", 0], over);
  const read = (over: Record<number, unknown>, now = T + 60 * MIN) => readLiveCalls([row(over)], now)[0];
  assert.deepEqual([read({ 8: 1, 10: 90 }).status, read({ 8: 1, 10: 90 }).store, read({ 8: 1 }).phone], ["Answered", "Kormangala Store", "+919000000001"]);
  assert.deepEqual([read({ 11: "no_agent_online" }).status, read({ 11: "no_agent_online" }).reason], ["Missed", "No expert online"]);
  assert.equal(read({}).status, "Left before an answer"); assert.equal(read({ 12: 1 }).status, "Failed");
  assert.equal(read({}, T + MIN), undefined, "still ringing");
  assert.equal(hasNumber(read({ 6: "" }).phone), false); assert.equal(phoneOf(read({ 6: "" }).phone), "Number not known");
  assert.equal(branch("The Curioso", "the-curioso"), "The Curioso");
  assert.equal(sameNames([call("1", 0, "Missed", { seller: "Channel 9", store: "Channel 9" })], [call("2", 0, "Missed", { seller: "Channel 9", store: "Channell Nine" })])[0].store, "Channell Nine");
  assert.deepEqual(readLiveCalls(null, T), []);
});

test("the export holds every call, in IST, and its summary matches the page", async () => {
  const calls = [call("+919876543210", 0, "Missed"), call("+919876543210", 5, "Answered", { product: "=1+1" }), call("+919999999999", 0, "Answered")];
  const data = { readAt: new Date(T).toISOString(), liveAt: null, bookings: [], calls: [...calls, call("+919876543211", 9, "Answered", { id: "ph:1" })] };
  const lines = callsCsv(data).split("\r\n");
  assert.equal(lines.length, 5); assert.match(lines[1], /^"2026-12-23 10:09:00","98765 43211".*"PostHog"$/); assert.ok(lines[2].includes(`"'=1+1"`));
  const book = callsWorkbook(data), value = (at: string) => (book.getWorksheet("Summary")!.getCell(at).value as { result: number }).result;
  assert.equal(book.getWorksheet("All calls")!.rowCount, 5);
  assert.deepEqual([value("B2"), value("B3")], [3, 2], "the repeated-digit number is left out");
  assert.ok((await book.xlsx.writeBuffer()).byteLength > 1000);
});
