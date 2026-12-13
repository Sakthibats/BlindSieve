import { sanitiseDescription } from "./sanitise";
import type { BankProfile, Extraction, Line, Region, TextItem } from "./types";

/** Groups text items into lines: same page, baselines within `tolerance` PDF units. */
export function groupLines(items: TextItem[], tolerance = 2): Line[] {
  const sorted = items
    .filter((item) => item.text.trim() !== "")
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);

  const lines: Line[] = [];
  for (const item of sorted) {
    const last = lines.at(-1);
    const anchor = last?.items[0];
    if (last && anchor && anchor.page === item.page && Math.abs(anchor.y - item.y) <= tolerance) {
      last.items.push(item);
    } else {
      lines.push({ page: item.page, items: [item], text: "" });
    }
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((item) => item.text.trim()).join(" ");
  }
  return lines;
}

/** The area a line covers, padded slightly so the preview shows the whole row. */
function boundsOf(line: Line, padding = 2): Region {
  const left = Math.min(...line.items.map((i) => i.x));
  const right = Math.max(...line.items.map((i) => i.x + i.width));
  const height = Math.max(...line.items.map((i) => i.height));
  const baseline = Math.min(...line.items.map((i) => i.y));
  const descent = height * 0.25;
  return {
    page: line.page,
    x: left - padding,
    y: baseline - descent - padding,
    width: right - left + padding * 2,
    height: height + descent + padding * 2,
  };
}

/** Keeps only the lines the profile recognises as transaction rows, and cleans them. */
export function extractRows(items: TextItem[], profile: BankProfile): Extraction {
  const extraction: Extraction = { rows: [], kept: [] };
  for (const line of groupLines(items)) {
    const parsed = profile.parseLine(line.text);
    if (!parsed) continue;
    extraction.rows.push({
      date: parsed.date,
      description: sanitiseDescription(parsed.description),
      amountMinor: parsed.amountMinor,
      currency: profile.currency,
    });
    extraction.kept.push(boundsOf(line));
  }
  return extraction;
}
