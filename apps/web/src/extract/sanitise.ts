// Transfers usually name the person on the other side, so keep only the kind of transfer.
const TRANSFER_PREFIX = /^(PAYNOW|FAST|IBG|TRANSFER)\b/;
// 16-digit card numbers, with or without spaces or dashes between groups of four.
const CARD_NUMBER = /\b\d{4}(?:[ -]?\d{4}){2,3}\b/g;
// Masked card numbers such as XXXX-1234 or ****1234.
const MASKED_CARD = /[X*]{4,}[ -]?\d{4}\b/g;
// Reference numbers, phone numbers and account numbers.
const LONG_DIGITS = /\d{6,}/g;

/** Removes details that can identify a person or account from a transaction description. */
export function sanitiseDescription(raw: string): string {
  const upper = raw.toUpperCase().trim();

  const transfer = TRANSFER_PREFIX.exec(upper);
  if (transfer) {
    return transfer[1] === "TRANSFER" ? "TRANSFER" : `${transfer[1]} TRANSFER`;
  }

  return upper
    .replace(CARD_NUMBER, " ")
    .replace(MASKED_CARD, " ")
    .replace(LONG_DIGITS, " ")
    .replace(/\s+/g, " ")
    .trim();
}
