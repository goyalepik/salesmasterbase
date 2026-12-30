// Reads the team's roster workbook into a Roster. Tabs used: "Curioso Store" and "Retail Store" (week off, breaks), "CDE Idle Time" (shift, store, app accounts), "CDE Idle Data" (daily login log).
import ExcelJS from "exceljs";
import type { Break, Cde, DayLog, LogStatus, Roster } from "./roster";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
function text(cell: ExcelJS.Cell): string {
  const v = cell.value as unknown;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v !== "object") return String(v).trim();
  const o = v as { result?: unknown; richText?: { text: string }[]; text?: unknown };
  if (o.richText) return o.richText.map((t) => t.text).join("").trim();
  if (o.result instanceof Date) return o.result.toISOString().slice(0, 10);
  return typeof o.result === "string" || typeof o.result === "number" ? String(o.result).trim() : typeof o.text === "string" ? o.text.trim() : "";
}
const key = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, " ").trim();
const offDay = (s: string) => { const i = DAYS.indexOf(key(s)); return i < 0 ? null : i; };
/** "2:00pm (30mins)" or "11:00(15mins)". A time with no am or pm is read as the one inside the shift. */
export function readBreak(s: string, from: number): Break | null {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*\(\s*(\d+)/i.exec(s);
  if (!m) return null;
  let at = (Number(m[1]) % 12) * 60 + Number(m[2] ?? 0);
  if (m[3] ? m[3].toLowerCase() === "pm" : at < from) at += 720;
  return { at, mins: Number(m[4]) };
}
/** "9 am - 6 pm" → minutes. Midnight at the end is 1440. */
export function readShift(s: string): [number, number] | null {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*(?:-|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(s);
  if (!m) return null;
  const min = (h: string, mm: string | undefined, half: string) => (Number(h) % 12) * 60 + Number(mm ?? 0) + (half.toLowerCase() === "pm" ? 720 : 0);
  return [min(m[1], m[2], m[3]), min(m[4], m[5], m[6]) || 1440];
}

type Table = Record<string, string>[];
/** Rows under a heading row that starts with the given words, until the first empty row. Repeated headings get a number. */
function table(sheet: ExcelJS.Worksheet | undefined, first: string, has: string): Table {
  if (!sheet) return [];
  // Asking the sheet for its width reads every row, so ask once.
  const out: Table = [], width = Math.min(sheet.columnCount, 40), last = sheet.rowCount; let head: string[] | null = null;
  for (let i = 1; i <= last; i++) {
    const cells = Array.from({ length: width }, (_, j) => text(sheet.getRow(i).getCell(j + 1)));
    if (!head) { if (key(cells[0]) === first && cells.some((c) => key(c) === has)) head = cells.map((c, j) => { const k = key(c), n = cells.slice(0, j).filter((x) => key(x) === k).length; return n ? `${k} ${n + 1}` : k; }); continue; }
    if (!cells[0]) break;
    out.push(Object.fromEntries(head.map((h, j) => [h, cells[j]])));
  }
  return out;
}

export async function readRoster(file: ArrayBuffer | Uint8Array, name: string, now: Date): Promise<Roster> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(file as ArrayBuffer);
  const tab = (t: string) => book.worksheets.find((w) => key(w.name) === t);
  const store = table(tab("curioso store"), "cde", "week off"), shop = table(tab("retail store"), "cde", "week off"), idle = table(tab("cde idle time"), "cde", "shift used"), accounts = table(tab("cde idle time"), "cde", "cockpit accounts combined");
  if (!store.length && !shop.length) throw new Error("This file has no Curioso Store or Retail Store tab with a CDE and Week Off column.");
  const cdes = new Map<string, Cde>();
  const add = (row: Record<string, string>, retail: boolean) => {
    const id = key(row.cde), extra = idle.find((x) => key(x.cde) === id), desk = row.desk ?? "", label = extra?.["store and desk"] || `${row.store}${desk ? `: ${desk}` : ""}`;
    const shift = readShift(extra?.["shift used"] ?? "") ?? (retail ? [600, 1200] : /night|evening/i.test(desk) ? [900, 1440] : /morning/i.test(desk) ? [540, 1080] : null);
    if (!shift || cdes.has(id)) return;
    const [place, seat = desk] = label.split(/:\s*/), breaks = Object.keys(row).filter((h) => h.startsWith("break")).map((h) => readBreak(row[h], shift[0])).filter((b) => b !== null);
    cdes.set(id, { name: row.cde, store: place, desk: seat, from: shift[0], to: shift[1], off: offDay(row["week off"] ?? ""), breaks, accounts: (accounts.find((x) => key(x.cde) === id)?.["cockpit accounts combined"] ?? "").split(" + ").map((a) => a.replace(/\[.*?\]/g, "").trim()).filter(Boolean) });
  };
  store.forEach((r) => add(r, false)); shop.forEach((r) => add(r, true));
  const log: Roster["log"] = {}, STATUS: Record<string, LogStatus> = { in: "in", "no login": "none", "week off": "off" };
  for (const r of table(tab("cde idle data"), "date", "status")) {
    const status = STATUS[key(r.status)], cde = cdes.get(key(r.cde));
    if (!status || !cde) continue;
    (log[r.date.slice(0, 10)] ??= {})[cde.name] = { status, online: Number(r["online min"]) || 0, onCall: Number(r["on calls min"]) || 0, onBreak: Number(r["on a break min"]) || 0 } satisfies DayLog;
  }
  return { file: name, savedAt: now.toISOString(), cdes: [...cdes.values()], log };
}
