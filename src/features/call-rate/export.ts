// The whole call list as an Excel workbook or a CSV: every tap, the grouped requests, and the booked calls. Times are IST.
import ExcelJS from "exceljs";
import { count, csv, isAnswered, phoneOf, teamPhones, toRequests, type Snapshot } from "./domain";

export type ExportData = Snapshot & { /** The end of the PostHog calls, or null when PostHog did not answer. */ liveAt: string | null };
type Column = [title: string, width: number];
type Row = (string | number | Date)[];

/** Excel has no time zones, so the IST clock time is written as if it were UTC. */
const ist = (ms: number) => new Date(Math.floor(ms / 1000) * 1000 + 19_800_000);
const TIME = "dd mmm yyyy, h:mm AM/PM";
const CALLS: Column[] = [["Date and time (IST)", 22], ["Phone", 18], ["Name", 20], ["Product", 50], ["Store", 26], ["Seller", 26], ["Status", 20], ["Why missed", 24], ["Expert (CDE)", 22], ["Result", 20], ["Talk time (seconds)", 18], ["Team or test number", 19], ["Source", 14]];
const REQUESTS: Column[] = [["First tap (IST)", 22], ["Last tap (IST)", 22], ["Phone", 18], ["Name", 20], ["Product", 50], ["Store", 26], ["Taps", 8], ["Answered", 11], ["Why missed", 24], ["Expert (CDE)", 22], ["Result", 20], ["Talk time (seconds)", 18], ["Team or test number", 19]];
const BOOKINGS: Column[] = [["Booked for (IST)", 22], ["Phone", 18], ["Name", 20], ["Product", 50], ["Store", 26], ["Expert (CDE)", 22], ["Status", 14], ["Team or test number", 19]];

/** The people in the list: names from their bookings, and whether the number looks like EPIK's own. */
function people(data: ExportData) {
  const names = new Map(data.bookings.filter((b) => b.name).map((b) => [b.phone, b.name])), team = new Set(teamPhones(data.calls).map((t) => t.phone));
  return { name: (phone: string) => names.get(phone) ?? "", team, test: (phone: string) => (team.has(phone) ? "Yes" : "No") };
}

export function callLines(data: ExportData): Row[] {
  const who = people(data);
  return [...data.calls].sort((a, b) => b.at - a.at).map((c) => [ist(c.at), phoneOf(c.phone), who.name(c.phone), c.product, c.store, c.seller, c.status, isAnswered(c) ? "" : c.reason, c.expert, c.outcome, c.seconds, who.test(c.phone), c.id.startsWith("ph:") ? "PostHog" : "Marketplace"]);
}

export const callsCsv = (data: ExportData): string => csv(CALLS.map(([title]) => title), callLines(data).map((row) => row.map((v) => (v instanceof Date ? v.toISOString().slice(0, 19).replace("T", " ") : v))));

function addSheet(book: ExcelJS.Workbook, name: string, columns: Column[], rows: Row[]) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map(([header, width]) => ({ header, width, style: { font: { name: "Arial", size: 10 }, ...(header.includes("(IST)") ? { numFmt: TIME } : {}) } }));
  sheet.addRows(rows);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } };
  sheet.getRow(1).eachCell((c) => { c.font = { name: "Arial", size: 10, bold: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECF8" } }; });
}

export function callsWorkbook(data: ExportData): ExcelJS.Workbook {
  const book = new ExcelJS.Workbook(), summary = book.addWorksheet("Summary"), who = people(data), requests = toRequests(data.calls);
  const total = count(requests.filter((r) => !who.team.has(r.phone))), read = ist(Date.parse(data.readAt));
  addSheet(book, "All calls", CALLS, callLines(data));
  addSheet(book, "Requests", REQUESTS, requests.map((r) => [ist(r.first), ist(r.last), phoneOf(r.phone), who.name(r.phone), r.product, r.store, r.taps, r.answered ? "Yes" : "No", r.reason, r.expert, r.outcome, r.seconds, who.test(r.phone)]));
  addSheet(book, "Booked calls", BOOKINGS, [...data.bookings].sort((a, b) => b.at - a.at).map((b) => [ist(b.at), phoneOf(b.phone), b.name, b.product, b.store, b.expert, b.status, who.test(b.phone)]));
  summary.columns = [30, 24, 90].map((width) => ({ width, style: { font: { name: "Arial", size: 10 } } }));
  summary.addRows([
    ["Open call rate", null, "Team and test numbers are left out of these figures, as on the page."],
    ["Call requests", { formula: 'COUNTIF(Requests!M:M,"No")', result: total.requests }, "Repeat taps by one person for one product within 30 minutes count as one request."],
    ["Answered", { formula: 'COUNTIFS(Requests!M:M,"No",Requests!H:H,"Yes")', result: total.answered }],
    ["Missed", { formula: "B2-B3", result: total.missed }],
    ["Open call rate", { formula: "IF(B2=0,0,B3/B2)", result: total.rate ?? 0 }],
    [],
    ["Marketplace calls up to", read, "Everything the calls page showed."],
    ["PostHog calls up to", data.liveAt ? ist(Date.parse(data.liveAt)) : "Not available", data.liveAt ? "About 9 in 10 calls. No expert name or result, and some phone numbers are not known." : "PostHog did not answer, so later calls are missing. Try again in a few minutes."],
    ["Booked calls read on", read, "Newer bookings are not included."],
  ]);
  summary.getCell("A1").font = { name: "Arial", size: 14, bold: true };
  for (const at of ["B2", "B3", "B4"]) summary.getCell(at).numFmt = "#,##0";
  summary.getCell("B5").numFmt = "0.0%";
  for (const at of ["B7", "B8", "B9"]) summary.getCell(at).numFmt = TIME;
  return book;
}
