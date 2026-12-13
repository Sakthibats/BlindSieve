import type { BankProfile, ParsedLine } from "./types";

// A made-up bank, used until we pick a real one. Its layout matches the synthetic statement
// in test/syntheticStatement.ts. Rows look like:
//   02 Nov 2026  GRAB *RIDE 8812345678  14.20
//   09 Nov 2026  REFUND AMAZON          23.99 CR

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ROW = new RegExp(
  `^(\\d{2}) (${MONTHS.join("|")}) (\\d{4}) (.+?) (\\d{1,3}(?:,\\d{3})*\\.\\d{2})( CR)?$`,
);

/** "1,234.56" to 123456. Expects the format matched by ROW. */
export function parseAmountMinor(amount: string): number {
  const [whole, cents] = amount.replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number(cents);
}

function isoDate(day: string, month: string, year: string): string | null {
  const monthIndex = MONTHS.indexOf(month);
  const date = new Date(Date.UTC(Number(year), monthIndex, Number(day)));
  if (date.getUTCDate() !== Number(day)) return null; // e.g. 31 Feb
  return date.toISOString().slice(0, 10);
}

export const exampleBank: BankProfile = {
  id: "example-bank",
  name: "Example Bank",
  currency: "SGD",
  parseLine(text: string): ParsedLine | null {
    const match = ROW.exec(text);
    if (!match) return null;
    const [, day, month, year, description, amount, credit] = match;
    const date = isoDate(day, month, year);
    if (!date) return null;
    const amountMinor = parseAmountMinor(amount);
    return { date, description, amountMinor: credit ? -amountMinor : amountMinor };
  },
};
