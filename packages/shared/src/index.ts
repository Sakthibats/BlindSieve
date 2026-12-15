import { z } from "zod";

// The upload payload: the only data that leaves the browser. Both the app and the API parse it
// with these schemas, and strict objects reject any field not listed here.

// The same patterns the browser's sanitiser removes. The API refuses anything that still has
// them, in case a client bug skipped cleaning.
const LONG_DIGITS = /\d{6,}/;
const CARD_NUMBER = /\b\d{4}(?:[ -]?\d{4}){2,3}\b/;

/** True when text has no card, account, reference or phone number in it. */
export function hasNoLongNumbers(value: string): boolean {
  return !LONG_DIGITS.test(value) && !CARD_NUMBER.test(value);
}

export const RowSchema = z.strictObject({
  date: z.iso.date(),
  description: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine(hasNoLongNumbers, {
      message: "Description contains a long number",
    }),
  amountMinor: z.number().int().refine((value) => value !== 0, { message: "Amount is zero" }),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export const UploadSchema = z.strictObject({
  /** Bank profile id, e.g. "hsbc-sg". */
  issuer: z.string().regex(/^[a-z0-9-]{2,40}$/),
  /** A name the user chooses for the card. Never the card number. */
  cardLabel: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .refine(hasNoLongNumbers, {
      message: "Card name contains a long number",
    }),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  rows: z.array(RowSchema).min(1).max(2000),
});

export type Row = z.infer<typeof RowSchema>;
export type Upload = z.infer<typeof UploadSchema>;

export interface UploadResult {
  statementId: string;
  inserted: number;
}

/** A saved statement. Deleting it deletes its transactions too. */
export interface StatementSummary {
  id: string;
  issuer: string;
  cardLabel: string;
  periodStart: string;
  periodEnd: string;
  /** ISO timestamp */
  uploadedAt: string;
  transactionCount: number;
  /** Net of the statement's rows, in minor units. */
  totalMinor: number;
  /** Rows whose category the user chose by hand. */
  userCategorised: number;
}

export interface Category {
  id: number;
  name: string;
}

export interface Transaction extends Row {
  id: string;
  categoryId: number | null;
  categorySource: "rule" | "user" | null;
}

export interface RuleResult {
  /** Rows a rule had categorised that now land in another category. */
  recategorised: number;
}

export interface MonthlyTotal {
  /** YYYY-MM */
  month: string;
  categoryId: number | null;
  amountMinor: number;
}
