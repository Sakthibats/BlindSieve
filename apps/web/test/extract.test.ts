import { describe, expect, it } from "vitest";
import { parseExampleBankLine } from "../src/extract/exampleBank";
import { parseAmountMinor } from "../src/extract/parse";
import { groupLines } from "../src/extract/extract";
import { sanitiseDescription } from "../src/extract/sanitise";
import type { TextItem } from "../src/extract/types";

describe("sanitiseDescription", () => {
  it.each([
    ["PAYNOW TO JOHN DOE", "PAYNOW TRANSFER"],
    ["fast transfer to mary 98765432", "FAST TRANSFER"],
    ["TRANSFER TO 123-456789-0", "TRANSFER"],
    ["GRAB *RIDE 8812345678", "GRAB *RIDE"],
    ["AMAZON MKTP XXXX-4242", "AMAZON MKTP"],
    ["AMAZON MKTP ****4242", "AMAZON MKTP"],
    ["REVERSAL 4111 1111 1111 1111", "REVERSAL"],
    ["REVERSAL 4111-1111-1111-1111", "REVERSAL"],
    ["7-ELEVEN 0123", "7-ELEVEN 0123"],
    ["  NTUC   FAIRPRICE ", "NTUC FAIRPRICE"],
  ])("%s becomes %s", (raw, cleaned) => {
    expect(sanitiseDescription(raw)).toBe(cleaned);
  });
});

describe("parseExampleBankLine", () => {
  it("reads a spending row", () => {
    expect(parseExampleBankLine("02 Nov 2026 GRAB *RIDE 14.20")).toEqual({
      date: "2026-11-02",
      description: "GRAB *RIDE",
      amountMinor: 1420,
    });
  });

  it("makes credits negative", () => {
    expect(parseExampleBankLine("10 Nov 2026 PAYMENT - THANK YOU 1,250.00 CR")?.amountMinor).toBe(
      -125000,
    );
  });

  it.each([
    "Statement date 15 Nov 2026",
    "Previous balance 1,250.00",
    "Minimum payment 50.00 due by 05 Dec 2026",
    "Card number 4111 1111 1111 1111",
    "31 Feb 2026 IMPOSSIBLE DATE 1.00",
    "02 Nov 2026 14.20",
  ])("ignores %s", (line) => {
    expect(parseExampleBankLine(line)).toBeNull();
  });
});

describe("parseAmountMinor", () => {
  it("avoids floating point", () => {
    expect(parseAmountMinor("1,042.10")).toBe(104210);
    expect(parseAmountMinor("0.29")).toBe(29);
  });
});

describe("groupLines", () => {
  const item = (text: string, x: number, y: number, page = 1): TextItem => ({
    page,
    text,
    x,
    y,
    width: 10,
    height: 10,
  });

  it("joins items on one baseline left to right, top line first", () => {
    const lines = groupLines([item("B", 100, 500.5), item("A", 50, 500), item("C", 50, 480)]);
    expect(lines.map((line) => line.text)).toEqual(["A B", "C"]);
  });

  it("keeps pages apart", () => {
    const lines = groupLines([item("A", 50, 500, 1), item("B", 50, 500, 2)]);
    expect(lines).toHaveLength(2);
  });
});
