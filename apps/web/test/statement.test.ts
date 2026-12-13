import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { exampleBank } from "../src/extract/exampleBank";
import { readStatement } from "../src/readStatement";
import { buildSyntheticStatement, EXPECTED_ROWS, IDENTITY_DETAILS } from "./syntheticStatement";

// End to end on a generated PDF: real pdf.js text extraction, then our parser.
describe("Example Bank statement", async () => {
  const bytes = await buildSyntheticStatement();
  const doc = await getDocument({ data: bytes }).promise;
  const noOcr = () => Promise.reject(new Error("Example Bank has a text layer"));
  const extraction = await readStatement(doc, exampleBank, noOcr);

  it("uses the first and last row dates when no period is printed", () => {
    expect(extraction.period).toEqual({ start: "2026-11-02", end: "2026-11-14" });
  });

  it("finds every transaction row, across pages", () => {
    expect(extraction.rows).toEqual(EXPECTED_ROWS);
  });

  it("keeps no identity detail in the data that would be sent", () => {
    const payload = JSON.stringify(extraction.rows);
    for (const detail of IDENTITY_DETAILS) {
      expect(payload).not.toContain(detail);
    }
  });

  it("uncovers only the row areas in the preview", () => {
    expect(extraction.kept).toHaveLength(EXPECTED_ROWS.length);
    expect(extraction.kept.filter((region) => region.page === 2)).toHaveLength(2);
  });
});
