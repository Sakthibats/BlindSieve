import { AMOUNT, dateWithin, isoDate, MONTHS, parseAmountMinor } from "./parse";
import type { BankProfile, Line, ParsedLine, Totals } from "./types";

// Citibank Singapore credit card statements. They have a text layer, so no OCR.
//
// Transaction rows, on page 2 onwards:
//   08 DEC   KOPI CORNER      Singapore   SG      8.50
//   25 DEC   FAST INCOMING PAYMENT              (300.00)
// Credits are in brackets. Dates have no year: it comes from the statement date.

const ROW = new RegExp(String.raw`^(\d{2}) (${MONTHS.join("|")}) (.+?) (\(?)(${AMOUNT})\)?$`, "i");
const STATEMENT_DATE = /Statement Date:? ([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})/;
// The account summary prints its six figures on one line: previous balance, payments and
// credits, purchases and advances, interest, fees and charges, current balance.
const SUMMARY = new RegExp(`^${Array(6).fill(`(${AMOUNT})`).join(" ")}$`);

/** The statement date, YYYY-MM-DD. It gives the year for row dates. */
export function findStatementDate(lines: Line[]): string | null {
  for (const line of lines) {
    const match = STATEMENT_DATE.exec(line.text);
    if (match) return isoDate(match[2], match[1], match[3]);
  }
  return null;
}

export function parseCitiLine(text: string, statementDate: string): ParsedLine | null {
  const match = ROW.exec(text);
  if (!match) return null;
  const [, day, month, description, credit, amount] = match;
  const date = dateWithin(day, month, statementDate);
  if (!date) return null;
  const amountMinor = parseAmountMinor(amount);
  return { date, description, amountMinor: credit ? -amountMinor : amountMinor };
}

export function findCitiTotals(lines: Line[]): Totals | null {
  for (const line of lines) {
    const match = SUMMARY.exec(line.text);
    if (!match) continue;
    const [previous, credits, purchases, interest, fees, current] = match.slice(1).map(parseAmountMinor);
    return {
      previousBalanceMinor: previous,
      creditsMinor: credits,
      debitsMinor: purchases + interest + fees,
      totalDueMinor: current,
    };
  }
  return null;
}

export const citiSingapore: BankProfile = {
  id: "citi-sg",
  name: "Citibank Singapore",
  currency: "SGD",
  source: { kind: "text" },
  read(lines) {
    const statementDate = findStatementDate(lines);
    if (!statementDate) return { rows: [], totals: null, period: null };
    const rows = lines.flatMap((line) => {
      const parsed = parseCitiLine(line.text, statementDate);
      return parsed ? [{ line, parsed }] : [];
    });
    const first = rows.map((row) => row.parsed.date).sort()[0];
    return {
      rows,
      totals: findCitiTotals(lines),
      // Only the statement date is printed, so the period starts at the first row.
      period: first ? { start: first, end: statementDate } : null,
    };
  },
};
