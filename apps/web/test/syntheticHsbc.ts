import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { Row } from "../src/extract/types";

// A made-up statement with the HSBC Singapore layout. Every name, number, merchant and amount
// is invented. Positions are in PDF units from the top of the page, as on the real layout.

const WIDTH = 595.44;
const HEIGHT = 841.68;

export const HSBC_IDENTITY_DETAILS = [
  "JANE Q SAMPLE",
  "SAMPLE",
  "4000-1234-5678-9010",
  "9010",
  "1234",
  "EXAMPLE ROAD",
  "#01-01",
  "000000",
];

export const HSBC_EXPECTED_ROWS: Row[] = [
  { date: "2026-10-12", description: "KOPI CORNER PTE LTD SINGAPORE", amountMinor: 850, currency: "SGD" },
  { date: "2026-10-17", description: "GRAB *FOOD", amountMinor: 2340, currency: "SGD" },
  { date: "2026-10-25", description: "OCBC VISA DIRECT SG", amountMinor: -30000, currency: "SGD" },
  { date: "2026-11-01", description: "CASHBACK PROMOTION", amountMinor: -420, currency: "SGD" },
  { date: "2026-11-02", description: "FAIRMART SUPERSTORE", amountMinor: 121575, currency: "SGD" },
];

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

function at(page: PDFPage, font: PDFFont, text: string, x: number, top: number, size = 9.5) {
  page.drawText(text, { x, y: HEIGHT - top - size * 0.75, size, font });
}

function rightAt(page: PDFPage, font: PDFFont, text: string, right: number, top: number, size = 9.5) {
  at(page, font, text, right - font.widthOfTextAtSize(text, size), top, size);
}

function amount(page: PDFPage, font: PDFFont, value: string, top: number, credit = false) {
  rightAt(page, font, value, 362, top);
  if (credit) at(page, font, "CR", 362.5, top);
}

export async function buildSyntheticHsbc(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const { regular, bold } = fonts;
  const page = pdf.addPage([WIDTH, HEIGHT]);

  at(page, regular, "SAMPLE VISA CARD", 56, 70, 18);
  at(page, regular, "JANE Q SAMPLE", 56, 140, 13);
  at(page, regular, "4000-1234-5678-9010", 60, 160, 10);

  at(page, regular, "Statement period", 60, 183, 9);
  at(page, regular, "From 08 OCT 2026 to 07 NOV 2026", 60, 198, 10);
  at(page, regular, "Total Due", 250, 183, 9);
  at(page, regular, "1,243.45", 250, 198, 10);

  at(page, regular, "POST    TRAN", 58, 283, 10.5);
  at(page, regular, "DATE    DATE    DESCRIPTION", 58, 296, 10.5);
  rightAt(page, regular, "AMOUNT(SGD)", 362, 296, 10.5);
  at(page, regular, "JANE Q SAMPLE 4000-XXXX-XXXX-9010", 60, 313, 8.5);

  at(page, regular, "Previous Statement Balance", 141, 334);
  amount(page, regular, "300.00", 334);

  const rows: [string, string, string, string, boolean, PDFFont, string?][] = [
    ["14 Oct", "12 Oct", "KOPI CORNER PTE LTD      Singapore", "8.50", false, regular, "SG"],
    ["18 Oct", "17 Oct", "GRAB *FOOD 8812345678", "23.40", false, regular],
    ["25 Oct", "25 Oct", "OCBC              Visa Direct SG", "300.00", true, bold],
    ["01 Nov", "01 Nov", "CASHBACK PROMOTION", "4.20", true, bold],
    ["03 Nov", "02 Nov", "FAIRMART SUPERSTORE", "1,215.75", false, regular, "SINGAPORE SG"],
  ];
  rows.forEach(([posted, used, description, value, credit, font, wrap], index) => {
    const top = 353 + index * 28;
    at(page, font, posted, 60, top);
    at(page, font, used, 105, top);
    at(page, font, description, 141, top);
    amount(page, font, value, top, credit);
    if (wrap) at(page, regular, wrap, 141, top + 10);
  });
  at(page, regular, "Total Due", 141, 499, 14);
  rightAt(page, regular, "1,243.45", 362, 499, 14);

  const summary: [string, string][] = [
    ["ACCOUNT SUMMARY", "SGD"],
    ["Previous Statement Balance", "300.00"],
    ["Payments & Credits", "304.20CR"],
    ["Purchases & Debits", "1,247.65"],
    ["GST Charges", "0.00"],
    ["GST Reversals", "0.00"],
    ["Total Account Balance (incl GST)", "1,243.45"],
  ];
  summary.forEach(([label, value], index) => {
    const top = 281 + index * 13;
    at(page, regular, label, 390, top);
    rightAt(page, regular, value, 582, top);
  });
  at(page, regular, "Minimum Payment", 390, 398);
  rightAt(page, regular, "50.00", 582, 398);
  at(page, regular, "Credit Limit (SGD)", 390, 440);
  rightAt(page, regular, "20,000.00", 582, 440);

  ["MS JANE Q SAMPLE", "1 EXAMPLE ROAD", "#01-01", "SINGAPORE 000000"].forEach((line, index) =>
    at(page, regular, line, 56, 731 + index * 12, 9),
  );

  return pdf.save();
}
