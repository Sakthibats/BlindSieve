import { sanitiseDescription } from "./sanitise";
import type { BankProfile, Check, Extraction, Line, Region, Row, TextItem, Totals } from "./types";

/** The area a group of text items covers, padded slightly so the preview shows the whole row. */
function boundsOf(items: TextItem[], padding = 2): Region {
  const left = Math.min(...items.map((i) => i.x));
  const right = Math.max(...items.map((i) => i.x + i.width));
  const height = Math.max(...items.map((i) => i.height));
  const baseline = Math.min(...items.map((i) => i.y));
  const descent = height * 0.25;
  return {
    page: items[0].page,
    x: left - padding,
    y: baseline - descent - padding,
    width: right - left + padding * 2,
    height: height + descent + padding * 2,
  };
}

/** Groups text-layer items into lines: same page, baselines within `tolerance` PDF units. */
export function groupLines(items: TextItem[], tolerance = 2): Line[] {
  const sorted = items
    .filter((item) => item.text.trim() !== "")
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);

  const groups: TextItem[][] = [];
  for (const item of sorted) {
    const anchor = groups.at(-1)?.[0];
    if (anchor && anchor.page === item.page && Math.abs(anchor.y - item.y) <= tolerance) {
      groups.at(-1)!.push(item);
    } else {
      groups.push([item]);
    }
  }

  return groups.map((group) => {
    group.sort((a, b) => a.x - b.x);
    return {
      page: group[0].page,
      text: group.map((item) => item.text.trim()).join(" "),
      region: boundsOf(group),
    };
  });
}

/** Compares the rows with the totals printed on the statement. */
export function checkTotals(rows: Row[], totals: Totals): Check[] {
  const debits = rows.filter((r) => r.amountMinor > 0).reduce((sum, r) => sum + r.amountMinor, 0);
  const credits = -rows.filter((r) => r.amountMinor < 0).reduce((sum, r) => sum + r.amountMinor, 0);
  return [
    { label: "Purchases and debits", expectedMinor: totals.debitsMinor, foundMinor: debits },
    { label: "Payments and credits", expectedMinor: totals.creditsMinor, foundMinor: credits },
    {
      label: "Previous balance plus purchases, minus credits",
      expectedMinor: totals.totalDueMinor,
      foundMinor: totals.previousBalanceMinor + debits - credits,
    },
  ].map((check) => ({ ...check, ok: check.expectedMinor === check.foundMinor }));
}

/** Keeps only the lines the profile recognises as transaction rows, cleans and checks them. */
export function extractRows(lines: Line[], profile: BankProfile): Extraction {
  const result = profile.read(lines);
  const rows = result.rows.map(({ parsed }) => ({
    date: parsed.date,
    description: sanitiseDescription(parsed.description),
    amountMinor: parsed.amountMinor,
    currency: profile.currency,
  }));
  const dates = rows.map((row) => row.date).sort();
  return {
    rows,
    kept: result.rows.map(({ line }) => line.region),
    checks: result.totals ? checkTotals(rows, result.totals) : null,
    period: result.period ?? (dates.length ? { start: dates[0], end: dates.at(-1)! } : null),
  };
}
