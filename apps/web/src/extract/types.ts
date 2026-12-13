/** A piece of text from the PDF, in PDF units. `y` is the baseline, measured from the page bottom. */
export interface TextItem {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Text items that share a baseline, left to right. */
export interface Line {
  page: number;
  items: TextItem[];
  text: string;
}

/** A rectangle on a page, in PDF units, measured from the bottom left. */
export interface Region {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One transaction. This is the only shape of data that may leave the device. */
export interface Row {
  /** YYYY-MM-DD */
  date: string;
  /** Cleaned by sanitiseDescription. */
  description: string;
  /** Integer minor units (cents). Spending is positive, credits and refunds are negative. */
  amountMinor: number;
  /** ISO 4217 code, e.g. "SGD". */
  currency: string;
}

/** What a bank profile reads from one line of text, before cleaning. */
export interface ParsedLine {
  date: string;
  description: string;
  amountMinor: number;
}

/**
 * One bank's statement layout. `parseLine` returns null for every line that is not a
 * transaction row: anything it does not recognise is dropped.
 */
export interface BankProfile {
  id: string;
  name: string;
  currency: string;
  parseLine(text: string): ParsedLine | null;
}

export interface Extraction {
  rows: Row[];
  /** Where each kept row is on the page, for the redacted preview. */
  kept: Region[];
}
