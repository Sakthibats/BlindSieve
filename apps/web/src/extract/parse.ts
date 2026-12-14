export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Matches an amount such as 1,234.56. */
export const AMOUNT = String.raw`\d{1,3}(?:,\d{3})*\.\d{2}`;

/** "1,234.56" to 123456, without floating point. Expects the format matched by AMOUNT. */
export function parseAmountMinor(amount: string): number {
  const [whole, cents] = amount.replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number(cents);
}

/** Day, month name (any case) and year to YYYY-MM-DD, or null for a date that doesn't exist. */
export function isoDate(day: string | number, month: string, year: string | number): string | null {
  const monthIndex = MONTHS.findIndex((m) => m.toLowerCase() === month.toLowerCase());
  if (monthIndex < 0) return null;
  const date = new Date(Date.UTC(Number(year), monthIndex, Number(day)));
  if (date.getUTCDate() !== Number(day)) return null; // e.g. 31 Feb
  return date.toISOString().slice(0, 10);
}

/** "12 Nov" to a full date: the latest such date on or before `end` (YYYY-MM-DD). */
export function dateWithin(day: string, month: string, end: string): string | null {
  const endYear = Number(end.slice(0, 4));
  const sameYear = isoDate(day, month, endYear);
  if (sameYear && sameYear <= end) return sameYear;
  return isoDate(day, month, endYear - 1);
}
