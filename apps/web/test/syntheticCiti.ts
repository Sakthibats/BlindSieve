import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { Row } from "../src/extract/types";

// A made-up statement with the Citibank Singapore layout. Every name, number, merchant and
// amount is invented. Positions are in PDF units from the top of the page, as on the real layout.

const WIDTH = 595.2;
const HEIGHT = 841.92;
const AMOUNT_RIGHT = 562;
// Where the card number is printed as a mailing mark, running off the right edge of every page.
const MARK_TOP = 167;

export const CITI_IDENTITY_DETAILS = [
  "JANE Q SAMPLE",
  "SAMPLE",
  "1 EXAMPLE ROAD",
  "#01-01",
  "000000",
  "5500000000000004",
  "5500 0000 0000 0004",
  "0004",
  "9010",
];

export const CITI_EXPECTED_ROWS: Row[] = [
  { date: "2026-12-25", description: "FAST TRANSFER", amountMinor: -30000, currency: "SGD" },
  { date: "2026-12-08", description: "KOPI CORNER SINGAPORE SG", amountMinor: 850, currency: "SGD" },
  { date: "2026-12-12", description: "MOVIE STREAM CO LOS ANGELES US", amountMinor: 1500, currency: "SGD" },
  { date: "2026-12-14", description: "CCY CONVERSION FEE SGD 15.00", amountMinor: 15, currency: "SGD" },
  { date: "2026-12-18", description: "FAIRMART SUPERSTORE SINGAPORE SG", amountMinor: 121575, currency: "SGD" },
  { date: "2026-12-21", description: "CITYCAB RIDES SINGAPORE SG", amountMinor: 1240, currency: "SGD" },
  { date: "2026-12-26", description: "REFUND FAIRMART SINGAPORE SG", amountMinor: -2000, currency: "SGD" },
  { date: "2026-12-28", description: "SUNRISE BAKEHOUSE SINGAPORE SG", amountMinor: 620, currency: "SGD" },
  { date: "2027-01-02", description: "HAWKER STALL 88 SINGAPORE SG", amountMinor: 450, currency: "SGD" },
];

function at(page: PDFPage, font: PDFFont, text: string, x: number, top: number, size = 8) {
  page.drawText(text, { x, y: HEIGHT - top - size * 0.75, size, font });
}

function rightAt(page: PDFPage, font: PDFFont, text: string, right: number, top: number, size = 8) {
  at(page, font, text, right - font.widthOfTextAtSize(text, size), top, size);
}

function newPage(pdf: PDFDocument, font: PDFFont, number: number): PDFPage {
  const page = pdf.addPage([WIDTH, HEIGHT]);
  rightAt(page, font, `Page ${number} of 3`, 520, 60);
  at(page, font, "5500000000000004", 584, MARK_TOP, 6);
  return page;
}

function cardHeader(page: PDFPage, font: PDFFont, top: number) {
  at(page, font, "EXAMPLE REWARDS CARD 5500 0000 0000 0004", 46, top);
  at(page, font, "Payment Due Date: January 31, 2027", 400, top);
}

// A row: date, then the description in columns (merchant, city, country), then the amount.
type RowSpec = [date: string, columns: string[], amount: string, wrap?: string];

function rows(page: PDFPage, font: PDFFont, specs: RowSpec[], firstTop: number) {
  specs.forEach(([date, columns, amount, wrap], index) => {
    const top = firstTop + index * 18;
    at(page, font, date, 46, top);
    columns.forEach((column, i) => at(page, font, column, 110 + i * 110, top));
    rightAt(page, font, amount, AMOUNT_RIGHT, top);
    if (wrap) at(page, font, wrap, 110, top + 9);
  });
}

export async function buildSyntheticCiti(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  // Page 1: bill summary, address and payment slip. No transactions.
  const first = newPage(pdf, font, 1);
  at(first, font, "YOUR BILL SUMMARY", 300, 110);
  at(first, font, "000000 0005500000000000004", 50, 125);
  at(first, font, "Statement Date", 300, 140);
  at(first, font, "January 06, 2027", 450, 140);
  at(first, font, "Credit Limit", 300, 155);
  at(first, font, "$20,000.00", 450, 155);
  ["JANE Q SAMPLE", "1 EXAMPLE ROAD", "#01-01", "SINGAPORE 000000"].forEach((line, i) =>
    at(first, font, line, 50, 170 + i * 12),
  );
  at(first, font, "Current Balance", 300, 170);
  at(first, font, "$1,242.50", 450, 170);
  at(first, font, "EXAMPLE REWARDS CARD", 50, 300);
  ["1,242.50", "0.00", "50.00"].forEach((value, i) => rightAt(first, font, value, 300 + i * 80, 300));
  at(first, font, "PAYMENT SLIP", 50, 600);
  at(first, font, "JANE Q SAMPLE", 50, 620);
  at(first, font, "Statement Date: January 06, 2027", 380, 620);
  at(first, font, "5500000000000004", 150, 650);
  rightAt(first, font, "1,242.50", 330, 650);
  rightAt(first, font, "50.00", 450, 650);

  // Page 2: account summary, payments, then the card's transactions.
  const second = newPage(pdf, font, 2);
  cardHeader(second, font, 100);
  const summary = ["300.00", "320.00", "1,262.35", "0.00", "0.15", "1,242.50"];
  ["PREVIOUS", "PAYMENTS", "PURCHASES", "INTEREST", "FEES", "CURRENT"].forEach((label, i) =>
    at(second, font, label, 60 + i * 90, 240),
  );
  summary.forEach((value, i) => rightAt(second, font, value, 100 + i * 90, 260));
  at(second, font, "Retail Interest Rate: 25.00% p.a.", 46, 280);
  at(second, font, "DATE", 46, 300);
  at(second, font, "DESCRIPTION", 110, 300);
  rightAt(second, font, "AMOUNT (SGD)", AMOUNT_RIGHT, 300);
  at(second, font, "BALANCE PREVIOUS STATEMENT", 110, 340);
  rightAt(second, font, "300.00", AMOUNT_RIGHT, 340);
  rows(second, font, [["25 DEC", ["FAST INCOMING PAYMENT"], "(300.00)"]], 355);
  at(second, font, "SUB-TOTAL:", 110, 372);
  rightAt(second, font, "0.00", AMOUNT_RIGHT, 372);
  at(second, font, "EXAMPLE REWARDS CARD 5500 0000 0000 0004 - JANE Q SAMPLE", 46, 392);
  rows(
    second,
    font,
    [
      ["08 DEC", ["KOPI CORNER", "Singapore", "SG"], "8.50"],
      ["12 DEC", ["MOVIE STREAM CO", "Los Angeles", "US"], "15.00"],
      ["14 DEC", ["CCY CONVERSION FEE", "SGD", "15.00"], "0.15"],
      ["18 DEC", ["FAIRMART SUPERSTORE", "SINGAPORE", "SG"], "1,215.75"],
      ["21 DEC", ["CITYCAB RIDES", "SINGAPORE", "SG"], "12.40", "XXXX-XXXX-XXXX-9010"],
      ["26 DEC", ["REFUND FAIRMART", "SINGAPORE", "SG"], "(20.00)"],
    ],
    410,
  );

  // Page 3: the first row sits at the same height as the mailing mark.
  const third = newPage(pdf, font, 3);
  cardHeader(third, font, 120);
  at(third, font, "DATE", 46, 145);
  at(third, font, "DESCRIPTION", 110, 145);
  rightAt(third, font, "AMOUNT (SGD)", AMOUNT_RIGHT, 145);
  rows(
    third,
    font,
    [
      ["28 DEC", ["SUNRISE BAKEHOUSE", "SINGAPORE", "SG"], "6.20"],
      ["02 JAN", ["HAWKER STALL 88", "SINGAPORE", "SG"], "4.50"],
    ],
    MARK_TOP,
  );
  at(third, font, "SUB-TOTAL:", 110, 210);
  rightAt(third, font, "1,242.50", AMOUNT_RIGHT, 210);
  at(third, font, "GRAND TOTAL", 110, 228);
  rightAt(third, font, "1,242.50", AMOUNT_RIGHT, 228);
  ["1,200", "85", "0", "0", "0", "0", "1,285"].forEach((value, i) =>
    rightAt(third, font, value, 80 + i * 75, 300),
  );

  return pdf.save();
}
