import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { Row } from "../src/extract/types";

// A made-up "Example Bank" statement. Every name, address and number in it is invented.
// It holds identity details on purpose, so tests can check that none of them are extracted.

export const IDENTITY_DETAILS = [
  "JANE Q SAMPLE",
  "SAMPLE",
  "12 Fake Street",
  "Singapore 000000",
  "4111 1111 1111 1111",
  "4111",
  "JOHN DOE",
  "8812345678",
  "4242",
];

const ROWS: [date: string, description: string, amount: string][] = [
  ["02 Nov 2026", "GRAB *RIDE 8812345678", "14.20"],
  ["05 Nov 2026", "PAYNOW TO JOHN DOE", "50.00"],
  ["07 Nov 2026", "NTUC FAIRPRICE", "86.35"],
  ["09 Nov 2026", "REFUND AMAZON MKTP ****4242", "23.99 CR"],
  ["10 Nov 2026", "PAYMENT - THANK YOU", "1,250.00 CR"],
];

const PAGE_TWO_ROWS: typeof ROWS = [
  ["12 Nov 2026", "SPOTIFY", "10.98"],
  ["14 Nov 2026", "COLD STORAGE", "1,042.10"],
];

export const EXPECTED_ROWS: Row[] = [
  { date: "2026-11-02", description: "GRAB *RIDE", amountMinor: 1420, currency: "SGD" },
  { date: "2026-11-05", description: "PAYNOW TRANSFER", amountMinor: 5000, currency: "SGD" },
  { date: "2026-11-07", description: "NTUC FAIRPRICE", amountMinor: 8635, currency: "SGD" },
  { date: "2026-11-09", description: "REFUND AMAZON MKTP", amountMinor: -2399, currency: "SGD" },
  { date: "2026-11-10", description: "PAYMENT - THANK YOU", amountMinor: -125000, currency: "SGD" },
  { date: "2026-11-12", description: "SPOTIFY", amountMinor: 1098, currency: "SGD" },
  { date: "2026-11-14", description: "COLD STORAGE", amountMinor: 104210, currency: "SGD" },
];

const SIZE = 10;
const RIGHT_EDGE = 545;

function text(page: PDFPage, font: PDFFont, value: string, x: number, y: number) {
  page.drawText(value, { x, y, size: SIZE, font });
}

function rightAligned(page: PDFPage, font: PDFFont, value: string, y: number) {
  text(page, font, value, RIGHT_EDGE - font.widthOfTextAtSize(value, SIZE), y);
}

function rowsTable(page: PDFPage, font: PDFFont, rows: typeof ROWS, top: number) {
  text(page, font, "Date", 50, top);
  text(page, font, "Description", 140, top);
  rightAligned(page, font, "Amount (SGD)", top);
  rows.forEach(([date, description, amount], index) => {
    const y = top - 20 - index * 18;
    text(page, font, date, 50, y);
    text(page, font, description, 140, y);
    rightAligned(page, font, amount, y);
  });
}

export async function buildSyntheticStatement(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Example Bank statement for JANE Q SAMPLE");
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  const first = pdf.addPage([595, 842]);
  text(first, font, "Example Bank", 50, 790);
  text(first, font, "JANE Q SAMPLE", 50, 760);
  text(first, font, "12 Fake Street", 50, 746);
  text(first, font, "Singapore 000000", 50, 732);
  text(first, font, "Card number 4111 1111 1111 1111", 50, 700);
  text(first, font, "Statement date 15 Nov 2026", 50, 686);
  text(first, font, "Previous balance", 50, 660);
  rightAligned(first, font, "1,250.00", 660);
  text(first, font, "Minimum payment 50.00 due by 05 Dec 2026", 50, 646);
  rowsTable(first, font, ROWS, 610);

  const second = pdf.addPage([595, 842]);
  text(second, font, "JANE Q SAMPLE  Card ending 1111", 50, 790);
  rowsTable(second, font, PAGE_TWO_ROWS, 760);
  text(second, font, "Total new charges", 50, 700);
  rightAligned(second, font, "1,203.63", 700);

  return pdf.save();
}
