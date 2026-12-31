// Checks a monthly snapshot file before it replaces what Sales Monitoring or the Sales Map shows. Pure: tests use it.
import { MONTHS } from "./months";

export type MonthFile = { kind: "monitor" | "map"; month: string };
const isNumber = (v: unknown) => typeof v === "number" && Number.isFinite(v);

/** What the file is, or a plain sentence on why it can't be used. */
export function readMonthFile(json: string): MonthFile | string {
  let d: { month?: unknown; lines?: unknown; states?: unknown; cities?: unknown; totals?: { nmv?: unknown } } | null;
  try { d = JSON.parse(json); } catch { return "is not a month file"; }
  if (!d || typeof d !== "object" || typeof d.month !== "string") return "is not a month file";
  if (!MONTHS.includes(d.month)) return `is for ${d.month.slice(0, 20)}, which this site does not show yet`;
  if (Array.isArray(d.lines)) {
    const key = new Date(`1 ${d.month} UTC`).toISOString().slice(0, 7);
    const good = d.lines.length > 0 && d.lines.every((l) => typeof l?.day === "string" && l.day.startsWith(key) && isNumber(l.nmv) && isNumber(l.gmv) && typeof l.poc === "string");
    return good ? { kind: "monitor", month: d.month } : "has lines that are damaged or from another month";
  }
  if (Array.isArray(d.states) && Array.isArray(d.cities) && d.states.length && isNumber(d.totals?.nmv)) return { kind: "map", month: d.month };
  return "is not a month file";
}
