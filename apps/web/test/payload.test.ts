import { describe, expect, it } from "vitest";
import { exampleBank } from "../src/extract/exampleBank";
import type { Extraction } from "../src/extract/types";
import { buildUpload } from "../src/payload";

const extraction: Extraction = {
  rows: [{ date: "2026-11-02", description: "GRAB *RIDE", amountMinor: 1420, currency: "SGD" }],
  kept: [],
  checks: null,
  period: { start: "2026-11-01", end: "2026-11-30" },
};

describe("buildUpload", () => {
  it("holds the rows, the period and the card name, nothing else", () => {
    expect(buildUpload(extraction, exampleBank, "Everyday card")).toEqual({
      issuer: "example-bank",
      cardLabel: "Everyday card",
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      rows: extraction.rows,
    });
  });

  it("refuses a card number as the card name", () => {
    expect(() => buildUpload(extraction, exampleBank, "4000 1234 5678 9010")).toThrow();
  });

  it("refuses a row that still has a long number", () => {
    const leaky = { ...extraction, rows: [{ ...extraction.rows[0], description: "REF 12345678" }] };
    expect(() => buildUpload(leaky, exampleBank, "Everyday card")).toThrow();
  });
});
