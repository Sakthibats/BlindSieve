import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { citiSingapore, findCitiTotals, findStatementDate, parseCitiLine } from "../src/extract/citi";
import type { Line } from "../src/extract/types";
import { readStatement } from "../src/readStatement";
import { buildSyntheticCiti, CITI_EXPECTED_ROWS, CITI_IDENTITY_DETAILS } from "./syntheticCiti";

const line = (text: string): Line => ({
  page: 2,
  text,
  region: { page: 2, x: 0, y: 0, width: 10, height: 10 },
});

describe("parseCitiLine", () => {
  const statementDate = "2027-01-06";

  it("reads a row, taking the year from the statement date", () => {
    expect(parseCitiLine("08 DEC KOPI CORNER Singapore SG 8.50", statementDate)).toEqual({
      date: "2026-12-08",
      description: "KOPI CORNER Singapore SG",
      amountMinor: 850,
    });
    expect(parseCitiLine("02 JAN HAWKER STALL 88 SINGAPORE SG 4.50", statementDate)?.date).toBe(
      "2027-01-02",
    );
  });

  it("makes amounts in brackets negative", () => {
    expect(parseCitiLine("25 DEC FAST INCOMING PAYMENT (1,300.00)", statementDate)?.amountMinor).toBe(
      -130000,
    );
  });

  it("takes the last amount when the description holds one", () => {
    expect(parseCitiLine("14 DEC CCY CONVERSION FEE SGD 15.00 0.15", statementDate)).toEqual({
      date: "2026-12-14",
      description: "CCY CONVERSION FEE SGD 15.00",
      amountMinor: 15,
    });
  });

  it.each([
    "BALANCE PREVIOUS STATEMENT 300.00",
    "SUB-TOTAL: 0.00",
    "GRAND TOTAL 1,242.50",
    "XXXX-XXXX-XXXX-9010",
    "EXAMPLE REWARDS CARD 5500 0000 0000 0004 - JANE Q SAMPLE",
    "28 DEC SUNRISE BAKEHOUSE SINGAPORE SG 6.20 5500000000000004",
    "300.00 320.00 1,262.35 0.00 0.15 1,242.50",
  ])("ignores %s", (text) => {
    expect(parseCitiLine(text, statementDate)).toBeNull();
  });
});

describe("findStatementDate", () => {
  it("reads the statement date, with or without a colon", () => {
    expect(findStatementDate([line("Statement Date January 06, 2027")])).toBe("2027-01-06");
    expect(findStatementDate([line("JANE Q SAMPLE Statement Date: March 6, 2027")])).toBe("2027-03-06");
  });
});

describe("findCitiTotals", () => {
  it("reads the six-figure account summary", () => {
    expect(findCitiTotals([line("300.00 320.00 1,262.35 0.00 0.15 1,242.50")])).toEqual({
      previousBalanceMinor: 30000,
      creditsMinor: 32000,
      debitsMinor: 126250,
      totalDueMinor: 124250,
    });
  });

  it("ignores other rows of numbers", () => {
    expect(findCitiTotals([line("1,200 85 0 0 0 0 1,285"), line("1,242.50 0.00 50.00")])).toBeNull();
  });
});

// End to end on a generated PDF: real pdf.js text extraction, then the profile.
describe("Citibank Singapore statement", async () => {
  const bytes = await buildSyntheticCiti();
  const doc = await getDocument({ data: bytes }).promise;
  const noOcr = () => Promise.reject(new Error("Citibank statements have a text layer"));
  const extraction = await readStatement(doc, citiSingapore, noOcr);

  it("finds every transaction row, across pages", () => {
    expect(extraction.rows).toEqual(CITI_EXPECTED_ROWS);
  });

  it("adds up to the statement's totals", () => {
    expect(extraction.checks?.map((check) => check.ok)).toEqual([true, true, true]);
  });

  it("runs from the first row to the statement date", () => {
    expect(extraction.period).toEqual({ start: "2026-12-08", end: "2027-01-06" });
  });

  it("keeps no identity detail in the data that would be sent", () => {
    const payload = JSON.stringify(extraction.rows);
    for (const detail of CITI_IDENTITY_DETAILS) {
      expect(payload).not.toContain(detail);
    }
  });

  it("uncovers only the row areas, not the card number beside them", () => {
    expect(extraction.kept).toHaveLength(CITI_EXPECTED_ROWS.length);
    for (const region of extraction.kept) {
      expect(region.x + region.width).toBeLessThan(580);
    }
  });
});
