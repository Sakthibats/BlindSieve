import { AMOUNT, isoDate, MONTHS, parseAmountMinor } from "./parse";
import type { BankProfile, Line, ParsedLine, Period, Totals } from "./types";

// HSBC Singapore credit card statements. They have no text layer (every letter is drawn as an
// image), so text comes from OCR of three areas of page 1. The areas leave out the cardholder's
// name, card number and mailing address.
//
// Transaction rows (OCR text; spaces and the CR mark are not always read cleanly):
//   03 Nov  02 Nov  MERCHANT NAME   City    8.50
//   25Oct   25 Oct  OTHER BANK Visa Direct  300.00CR
// The first date is when the row was posted, the second when the card was used. Dates have no
// year: it comes from the statement period. OCR can read the O of a bold "Oct" as a zero.

const MONTH = `(${MONTHS.join("|")}|0ct)`;
const DAY_MONTH = String.raw`(\d{1,2}) ?${MONTH}`;
const ROW = new RegExp(
  String.raw`^${DAY_MONTH} ${DAY_MONTH} (.+?) (${AMOUNT}) ?(C[A-Z])?$`,
  "i",
);
const PERIOD = new RegExp(
  String.raw`From (\d{1,2}) ?${MONTH} ?(\d{4}) to (\d{1,2}) ?${MONTH} ?(\d{4})`,
  "i",
);

function totalOn(lines: Line[], label: RegExp): number | null {
  for (const line of lines) {
    const match = new RegExp(String.raw`${label.source}\s+(${AMOUNT}) ?(C[A-Z])?$`, "i").exec(
      line.text,
    );
    if (match) {
      const amount = parseAmountMinor(match[1]);
      return match[2] ? -amount : amount;
    }
  }
  return null;
}

/** The statement period. Its last day gives the year for row dates. */
export function findPeriod(lines: Line[]): Period | null {
  for (const line of lines) {
    const match = PERIOD.exec(line.text);
    if (!match) continue;
    const start = isoDate(match[1], match[2].replace(/^0/, "O"), match[3]);
    const end = isoDate(match[4], match[5].replace(/^0/, "O"), match[6]);
    return start && end ? { start, end } : null;
  }
  return null;
}

/** "12 Nov" to a full date: the latest such date on or before the period end. */
export function dateWithin(day: string, rawMonth: string, periodEnd: string): string | null {
  const month = rawMonth.replace(/^0/, "O");
  const endYear = Number(periodEnd.slice(0, 4));
  const sameYear = isoDate(day, month, endYear);
  if (sameYear && sameYear <= periodEnd) return sameYear;
  return isoDate(day, month, endYear - 1);
}

export function parseHsbcLine(text: string, periodEnd: string): ParsedLine | null {
  const match = ROW.exec(text);
  if (!match) return null;
  const [, , , usedDay, usedMonth, rawDescription, amount, credit] = match;
  const date = dateWithin(usedDay, usedMonth, periodEnd);
  if (!date) return null;
  // OCR sometimes reads specks in front of the description as punctuation.
  const description = rawDescription.replace(/^[^A-Za-z0-9]+/, "");
  const amountMinor = parseAmountMinor(amount);
  return { date, description, amountMinor: credit ? -amountMinor : amountMinor };
}

export function findTotals(lines: Line[]): Totals | null {
  const previousBalanceMinor = totalOn(lines, /Previous Statement Balance/);
  const creditsMinor = totalOn(lines, /Payments & Credits/);
  const debitsMinor = totalOn(lines, /Purchases & Debits/);
  const totalDueMinor = totalOn(lines, /Total Due/);
  if (
    previousBalanceMinor === null ||
    creditsMinor === null ||
    debitsMinor === null ||
    totalDueMinor === null
  ) {
    return null;
  }
  // Credits are printed with a CR mark; count them as a positive total.
  return { previousBalanceMinor, debitsMinor, creditsMinor: Math.abs(creditsMinor), totalDueMinor };
}

export const hsbcSingapore: BankProfile = {
  id: "hsbc-sg",
  name: "HSBC Singapore",
  currency: "SGD",
  source: {
    kind: "ocr",
    areas: [
      { page: 1, x: 52, top: 178, width: 190, height: 36 }, // statement period
      { page: 1, x: 50, top: 278, width: 332, height: 442 }, // transactions, above the address
      { page: 1, x: 388, top: 278, width: 205, height: 142 }, // account summary
    ],
  },
  read(lines) {
    const period = findPeriod(lines);
    if (!period) return { rows: [], totals: null, period: null };
    const rows = lines.flatMap((line) => {
      const parsed = parseHsbcLine(line.text, period.end);
      return parsed ? [{ line, parsed }] : [];
    });
    return { rows, totals: findTotals(lines), period };
  },
};
