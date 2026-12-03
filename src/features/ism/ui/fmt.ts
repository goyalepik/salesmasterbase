// Indian money, short and exact enough for a board slide.

export function money(v: number | null | undefined, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v), sign = v < 0 ? "−" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(digits ?? 2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(digits ?? 1)} L`;
  if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(digits ?? 1)}K`;
  return `${sign}₹${Math.round(a)}`;
}

export function rupees(v: number): string {
  return `${v < 0 ? "−" : ""}₹${Math.round(Math.abs(v)).toLocaleString("en-IN")}`;
}

export const int = (v: number) => Math.round(v).toLocaleString("en-IN");

export function pct(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

export function dayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function weekday(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}
