/** A piece of text from the PDF's text layer, in PDF units. `y` is the baseline, from the page bottom. */
export interface TextItem {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rectangle on a page, in PDF units, measured from the bottom left. */
export interface Region {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One line of text, from the text layer or from OCR, and where it is on the page. */
export interface Line {
  page: number;
  text: string;
  region: Region;
}

/** A page area to OCR, in PDF units, measured from the top left (as the page is seen). */
export interface OcrArea {
  page: number;
  x: number;
  top: number;
  width: number;
  height: number;
}

/** One transaction. This is the only shape of data that may leave the device. */
export interface Row {
  /** YYYY-MM-DD, the date the card was used. */
  date: string;
  /** Cleaned by sanitiseDescription. */
  description: string;
  /** Integer minor units (cents). Spending is positive, credits and refunds are negative. */
  amountMinor: number;
  /** ISO 4217 code, e.g. "SGD". */
  currency: string;
}

/** What a bank profile reads from one line, before cleaning. */
export interface ParsedLine {
  date: string;
  description: string;
  amountMinor: number;
}

/** Totals printed on the statement, used to check the rows. Read on the device, never sent. */
export interface Totals {
  previousBalanceMinor: number;
  debitsMinor: number;
  creditsMinor: number;
  totalDueMinor: number;
}

/** The statement's first and last day, YYYY-MM-DD. */
export interface Period {
  start: string;
  end: string;
}

export interface ProfileResult {
  rows: { line: Line; parsed: ParsedLine }[];
  /** Null when the statement doesn't print its period. */
  period: Period | null;
  /** Null when the statement's totals could not be found. */
  totals: Totals | null;
}

/**
 * One bank's statement layout. `read` returns only the lines it recognises as transaction
 * rows: anything it does not recognise is dropped.
 */
export interface BankProfile {
  id: string;
  name: string;
  currency: string;
  /** Where the text comes from: the PDF's text layer, or OCR of these page areas. */
  source: { kind: "text" } | { kind: "ocr"; areas: OcrArea[] };
  read(lines: Line[]): ProfileResult;
}

export interface Check {
  label: string;
  expectedMinor: number;
  foundMinor: number;
  ok: boolean;
}

export interface Extraction {
  rows: Row[];
  /** Where each kept row is on the page, for the redacted preview. */
  kept: Region[];
  /** Rows checked against the statement's totals. Null when no totals were found. */
  checks: Check[] | null;
  /** The statement period, or the first and last row dates when it isn't printed. */
  period: Period | null;
}
