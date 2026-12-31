// The months Sales Monitoring and the Sales Map can show. Each has its own snapshot file; add a month here when its file is ready.
export const MONTHS = ["December 2026", "November 2026"];

/** "December 2026" → "dec26", as in the file names. */
export const fileKey = (month: string) => `${month.slice(0, 3).toLowerCase()}${month.slice(-2)}`;
const at = (month: string) => Date.parse(`1 ${month} UTC`) || 0;
export const newestFirst = <T extends { month: string }>(list: T[]): T[] => [...list].sort((a, b) => at(b.month) - at(a.month));
