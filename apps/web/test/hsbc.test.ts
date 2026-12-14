import { describe, expect, it } from "vitest";
import { checkTotals, extractRows } from "../src/extract/extract";
import { findPeriod, findTotals, hsbcSingapore, parseHsbcLine } from "../src/extract/hsbc";
import { dateWithin } from "../src/extract/parse";
import type { Line, Row } from "../src/extract/types";

// Made-up lines in the form OCR returns them, including its usual mistakes.
const line = (text: string): Line => ({
  page: 1,
  text,
  region: { page: 1, x: 0, y: 0, width: 10, height: 10 },
});

describe("parseHsbcLine", () => {
  const end = "2026-11-07";

  it("uses the date the card was used, not the posting date", () => {
    expect(parseHsbcLine("14 Oct 12 Oct KOPI CORNER PTE LTD Singapore 8.50", end)).toEqual({
      date: "2026-10-12",
      description: "KOPI CORNER PTE LTD Singapore",
      amountMinor: 850,
    });
  });

  it.each([
    ["25Oct 25 Oct OCBC Visa Direct SG 300.00CR", -30000],
    ["25 Oct 25 Oct OCBC Visa Direct SG 300.00 CR", -30000],
    ["01 Nov 01Nov CASHBACK PROMOTION 4.20CH", -420],
    ["250ct 250ct OCBC Visa Direct SG 300.00CR", -30000],
    ["03 Nov 02 Nov FAIRMART 1,215.75", 121575],
  ])("reads %s despite OCR noise", (text, amountMinor) => {
    expect(parseHsbcLine(text, end)?.amountMinor).toBe(amountMinor);
  });

  it("drops specks OCR reads before the description", () => {
    expect(parseHsbcLine("14 Oct 12 Oct ~~ KOPI CORNER 8.50", end)?.description).toBe("KOPI CORNER");
  });

  it.each([
    "Previous Statement Balance 300.00",
    "JANE Q SAMPLE 4000-XXXX-XXXX-9010",
    "SINGAPORE SG",
    "Total Due 1,243.45",
    "DATE DATE DESCRIPTION AMOUNT(SGD)",
  ])("ignores %s", (text) => {
    expect(parseHsbcLine(text, end)).toBeNull();
  });
});

describe("dates without a year", () => {
  it("takes the year from the period end", () => {
    expect(dateWithin("12", "Oct", "2026-11-07")).toBe("2026-10-12");
  });

  it("goes back a year for December rows on a January statement", () => {
    expect(dateWithin("28", "Dec", "2027-01-06")).toBe("2026-12-28");
    expect(dateWithin("03", "Jan", "2027-01-06")).toBe("2027-01-03");
  });

  it("finds the period, including OCR's 0ct", () => {
    expect(findPeriod([line("From 08 SEP 2026 to 07 0CT 2026 |")])).toEqual({
      start: "2026-09-08",
      end: "2026-10-07",
    });
  });
});

describe("findTotals", () => {
  it("reads the summary and the total due", () => {
    const lines = [
      line("Previous Statement Balance 300.00"),
      line("Payments & Credits 304.20CR"),
      line("Purchases & Debits 1,247.65"),
      line("Total Due 1,243.45"),
    ];
    expect(findTotals(lines)).toEqual({
      previousBalanceMinor: 30000,
      creditsMinor: 30420,
      debitsMinor: 124765,
      totalDueMinor: 124345,
    });
  });

  it("returns null when a total is missing", () => {
    expect(findTotals([line("Purchases & Debits 1,247.65")])).toBeNull();
  });
});

describe("checkTotals", () => {
  const rows: Row[] = [
    { date: "2026-10-12", description: "A", amountMinor: 850, currency: "SGD" },
    { date: "2026-10-25", description: "B", amountMinor: -30000, currency: "SGD" },
  ];
  const totals = { previousBalanceMinor: 30000, debitsMinor: 850, creditsMinor: 30000, totalDueMinor: 850 };

  it("passes when the rows add up", () => {
    expect(checkTotals(rows, totals).every((check) => check.ok)).toBe(true);
  });

  it("fails when OCR misread an amount", () => {
    const misread = [{ ...rows[0], amountMinor: 350 }, rows[1]];
    expect(checkTotals(misread, totals).filter((check) => !check.ok)).toHaveLength(2);
  });
});

describe("hsbcSingapore", () => {
  it("keeps no rows when the statement period can't be read", () => {
    const extraction = extractRows([line("14 Oct 12 Oct KOPI CORNER 8.50")], hsbcSingapore);
    expect(extraction.rows).toEqual([]);
  });
});
