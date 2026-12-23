import assert from "node:assert/strict";
import test from "node:test";
import { byDay, callBacks, cell, count, experts, groups, reasons, teamPhones, toRebook, toRequests, type Booking, type Call } from "../src/features/call-rate/domain";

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
