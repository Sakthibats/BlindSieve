import { AMOUNT, isoDate, MONTHS, parseAmountMinor } from "./parse";
import type { BankProfile, ParsedLine } from "./types";

// A made-up bank with a text layer. Its layout matches the synthetic statement in
// test/syntheticStatement.ts. Rows look like:
//   02 Nov 2026  GRAB *RIDE 8812345678  14.20
//   09 Nov 2026  REFUND AMAZON          23.99 CR

const ROW = new RegExp(`^(\\d{2}) (${MONTHS.join("|")}) (\\d{4}) (.+?) (${AMOUNT})( CR)?$`);

export function parseExampleBankLine(text: string): ParsedLine | null {
  const match = ROW.exec(text);
  if (!match) return null;
  const [, day, month, year, description, amount, credit] = match;
  const date = isoDate(day, month, year);
  if (!date) return null;
  const amountMinor = parseAmountMinor(amount);
  return { date, description, amountMinor: credit ? -amountMinor : amountMinor };
}

export const exampleBank: BankProfile = {
  id: "example-bank",
  name: "Example Bank",
  currency: "SGD",
  source: { kind: "text" },
  read(lines) {
    const rows = lines.flatMap((line) => {
      const parsed = parseExampleBankLine(line.text);
      return parsed ? [{ line, parsed }] : [];
    });
    return { rows, totals: null, period: null };
  },
};
