import { UploadSchema, type Upload } from "@blindsieve/shared";
import type { BankProfile, Extraction } from "./extract/types";

/**
 * Builds the exact data that would be sent. Parsing with the shared schema means the browser
 * never sends a field or value the API would refuse.
 */
export function buildUpload(extraction: Extraction, profile: BankProfile, cardLabel: string): Upload {
  return UploadSchema.parse({
    issuer: profile.id,
    cardLabel,
    periodStart: extraction.period?.start,
    periodEnd: extraction.period?.end,
    rows: extraction.rows,
  });
}
