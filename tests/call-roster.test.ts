import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { toRequests, type Call } from "../src/features/call-rate/domain";
import { actions, explain, hourly, type Cde, type Roster } from "../src/features/call-rate/roster";
import { readBreak, readRoster, readShift } from "../src/features/call-rate/roster-file";

// Made-up people and stores. 2 Dec 2026 is a Wednesday.
const at = (time: string, day = "2026-12-02") => Date.parse(`${day}T${time}:00+05:30`);
const cde = (name: string, more: Partial<Cde> = {}): Cde => ({ name, store: "Alpha", desk: "", from: 540, to: 1080, off: 1, breaks: [{ at: 840, mins: 30 }], accounts: [`Epik ${name} (removed)`], ...more });
const log = (status: "in" | "none" | "off") => ({ status, online: 0, onCall: 0, onBreak: 0 });
const roster = (cdes: Cde[], day: Record<string, ReturnType<typeof log>> = {}): Roster => ({ file: "", savedAt: "", cdes, log: Object.keys(day).length ? { "2026-12-02": day } : {} });
/** Checks only the fields named in want. */
const like = (got: object, want: Record<string, unknown>) => { for (const k in want) assert.deepEqual((got as Record<string, unknown>)[k], want[k], k); };
let n = 0;
const call = (time: string, more: Partial<Call> = {}): Call => ({ id: `c${n++}`, at: at(time), seller: "", store: "Alpha Store", product: "Lamp", phone: `+9190000000${10 + n}`, expert: "", status: "Missed", reason: "Nobody answered", outcome: "", seconds: 0, ...more });
const talk = (time: string, expert: string, seconds: number) => call(time, { expert, seconds, status: "Answered", reason: "" });
const cause = (r: Roster, missed: Call, others: Call[] = []) => { const rows = toRequests([missed]), w = explain(rows, r, others).get(rows[0].id)!; return [w.cause, ...w.who]; };

describe("why a call was missed", () => {
  const two = [cde("Asha"), cde("Binu", { breaks: [{ at: 780, mins: 30 }] })], both = { Asha: log("in"), Binu: log("in") };
  it("rang while someone was free", () => assert.deepEqual(cause(roster([cde("Asha")], { Asha: log("in") }), call("11:00")), ["free", "Asha"]));
  it("counts only the CDE who was not on a call", () => assert.deepEqual(cause(roster(two, both), call("11:02"), [talk("11:00", "Epik Asha", 300)]), ["free", "Binu"]));
  it("says busy only when everyone was on a call", () => assert.deepEqual(cause(roster(two, both), call("11:02"), [talk("11:00", "Asha", 300), talk("11:01", "Binu", 300)])[0], "busy"));
  it("a finished call no longer keeps a CDE busy", () => assert.deepEqual(cause(roster([cde("Asha")], { Asha: log("in") }), call("11:10"), [talk("11:00", "Asha", 60)])[0], "free"));
  it("waiting in line means everyone was busy", () => assert.deepEqual(cause(roster(two, both), call("11:00", { reason: "Waited too long in line" }))[0], "busy"));
  it("planned break, unless someone else was free", () => {
    assert.deepEqual(cause(roster([cde("Asha")], { Asha: log("in") }), call("14:10")), ["break", "Asha"]);
    assert.deepEqual(cause(roster(two, both), call("14:10")), ["free", "Binu"]);
  });
  it("tells offline, no login, week off and no shift apart", () => {
    const off = (r: Roster, time = "11:00") => cause(r, call(time, { reason: "No expert online" }))[0];
    assert.deepEqual(off(roster([cde("Asha")], { Asha: log("in") })), "away");
    assert.deepEqual(off(roster([cde("Asha")], { Asha: log("none") })), "login");
    assert.deepEqual(off(roster([cde("Asha")], { Asha: log("off") })), "off");
    assert.deepEqual(off(roster([cde("Asha", { off: 3 })])), "off");
    assert.deepEqual(off(roster([cde("Asha")]), "20:00"), "shift");
    assert.deepEqual(off(roster([cde("Asha", { store: "Beta" })])), "roster");
  });
  it("asks only the brand's own desk", () => assert.deepEqual(cause(roster([cde("Asha", { desk: "Dreame (morning)" }), cde("Binu", { desk: "Ecovacs (morning)" })]), call("11:00", { product: "Dreame X50" })), ["free", "Asha"]));
  it("adds up by hour", () => {
    const rows = toRequests([call("11:00"), call("11:30"), talk("11:40", "Asha", 60)]), r = roster([cde("Asha")], { Asha: log("in") }), why = explain(rows, r, []);
    like(hourly(rows, why, r, ["2026-12-02"])[11], { received: 3, answered: 1, missed: 2, onShift: 1, causes: { free: 2 }, top: "free" });
    like(actions(rows, why)[0], { cause: "free", n: 2 });
  });
});

describe("the roster workbook", () => {
  it("reads times", () => {
    assert.deepEqual(readShift("3 pm - 12 am"), [900, 1440]);
    assert.deepEqual(readBreak("11:00(15mins)", 540), { at: 660, mins: 15 });
    assert.deepEqual(readBreak("2:00pm (30mins)", 540), { at: 840, mins: 30 });
    assert.deepEqual(readBreak("", 540), null);
  });
  it("reads shifts, breaks and logins", async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet("Curioso Store").addRows([["Title"], ["CDE", "Store", "Desk", "Week Off", "Break 1 ", "Break 2"], ["Asha", "Alpha", "Lamps (night)", "Monday", "5:00pm (15mins)", "9:30pm (30mins)"]]);
    book.addWorksheet("CDE Idle Data").addRows([["Date", "CDE", "Status", "Online (min)", "On calls (min)", "On a break (min)"], [new Date("2026-12-02"), "Asha", "In", 400, 30, 60], [new Date("2026-12-03"), "Asha", "No login"], [new Date("2026-12-04"), "Asha", "Not started"]]);
    const r = await readRoster(new Uint8Array(await book.xlsx.writeBuffer()), "x.xlsx", new Date(0));
    like(r.cdes[0], { name: "Asha", from: 900, to: 1440, off: 1, breaks: [{ at: 1020, mins: 15 }, { at: 1290, mins: 30 }] });
    assert.deepEqual(r.log, { "2026-12-02": { Asha: { status: "in", online: 400, onCall: 30, onBreak: 60 } }, "2026-12-03": { Asha: { status: "none", online: 0, onCall: 0, onBreak: 0 } } });
  });
  it("refuses a file without the tabs", async () => {
    const book = new ExcelJS.Workbook(); book.addWorksheet("Other");
    await assert.rejects(readRoster(new Uint8Array(await book.xlsx.writeBuffer()), "x.xlsx", new Date(0)), /This file has no/);
  });
});
