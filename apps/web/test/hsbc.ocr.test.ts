import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterAll, describe, expect, it } from "vitest";
import { hsbcSingapore } from "../src/extract/hsbc";
import { readStatement } from "../src/readStatement";
import { createNodeRecognise } from "./nodeOcr";
import { buildSyntheticHsbc, HSBC_EXPECTED_ROWS, HSBC_IDENTITY_DETAILS } from "./syntheticHsbc";

// The synthetic PDF uses standard fonts without embedding them, as pdf-lib does.
const standardFontDataUrl =
  join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts") + "/";

// End to end on a generated HSBC-layout PDF: render with pdf.js, OCR with Tesseract, then parse.
describe("HSBC Singapore statement, read by OCR", async () => {
  const ocr = await createNodeRecognise();
  afterAll(ocr.stop);
  const doc = await getDocument({ data: await buildSyntheticHsbc(), standardFontDataUrl }).promise;
  const extraction = await readStatement(doc, hsbcSingapore, ocr.recognise);

  it("finds every transaction row with the date the card was used", () => {
    expect(extraction.rows).toEqual(HSBC_EXPECTED_ROWS);
  });

  it("matches the statement's own totals", () => {
    expect(extraction.checks).not.toBeNull();
    expect(extraction.checks?.every((check) => check.ok)).toBe(true);
  });

  it("keeps no identity detail in the data that would be sent", () => {
    const payload = JSON.stringify(extraction.rows);
    for (const detail of HSBC_IDENTITY_DETAILS) {
      expect(payload).not.toContain(detail);
    }
  });

  it("reads the statement period", () => {
    expect(extraction.period).toEqual({ start: "2026-10-08", end: "2026-11-07" });
  });

  it("uncovers only the row areas in the preview", () => {
    expect(extraction.kept).toHaveLength(HSBC_EXPECTED_ROWS.length);
  });
}, 60_000);
