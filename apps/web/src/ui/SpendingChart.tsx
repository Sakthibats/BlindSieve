import { useEffect, useRef, useState } from "react";
import { formatMinor } from "./RowsTable";

/**
 * One fixed colour per category, so a category keeps its colour whatever else is shown.
 * Validated as a set (light surface): adjacent pairs pass the colour-blind check. Four of
 * them fall below 3:1 on white, so the table under the chart carries the exact values.
 */
const COLOURS: Record<string, string> = {
  Groceries: "#257de0",
  Dining: "#f47230",
  Transport: "#00b894",
  Shopping: "#f2a600",
  Subscriptions: "#ee7fac",
  Bills: "#008a17",
  Travel: "#6a4ce2",
  Health: "#ec4647",
};
const OTHER = "#9aa3b2";

export function colourOf(category: string): string {
  return COLOURS[category] ?? OTHER;
}

export interface Series {
  id: number;
  name: string;
}

interface Props {
  months: string[];
  series: Series[];
  amount: (categoryId: number, month: string) => number;
  currency: string;
}

const HEIGHT = 300;
const MARGIN = { top: 24, right: 8, bottom: 40, left: 52 };
const GAP = 2;
const RADIUS = 4;

function niceStep(max: number, count: number): number {
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10;
  return step * power;
}

/** Whole units in full below 10,000, then in thousands. */
function shortAmount(minor: number): string {
  const units = minor / 100;
  if (Math.abs(units) < 10_000) return Math.round(units).toLocaleString();
  return `${(units / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k`;
}

function monthParts(month: string): { name: string; year: string } {
  const [year, m] = month.split("-").map(Number);
  const name = new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString(undefined, {
    month: "short",
    timeZone: "UTC",
  });
  return { name, year: String(year) };
}

/** A column segment with a rounded top and a square base. */
function topRounded(x: number, y: number, width: number, height: number): string {
  const r = Math.min(RADIUS, height, width / 2);
  return [
    `M${x},${y + height}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + width - r}`,
    `Q${x + width},${y} ${x + width},${y + r}`,
    `V${y + height}`,
    "Z",
  ].join("");
}

interface Hover {
  x: number;
  y: number;
  category: string;
  month: string;
  value: number;
}

export function SpendingChart({ months, series, amount, currency }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<Hover | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Credits and refunds can make a category negative for a month; the chart shows only
  // spending, and the table keeps the exact figures.
  const value = (id: number, month: string) => Math.max(0, amount(id, month));
  const totals = months.map((m) => series.reduce((sum, s) => sum + value(s.id, m), 0));
  const max = Math.max(...totals, 100);
  const step = niceStep(max, 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = months.length ? plotWidth / months.length : 0;
  const barWidth = Math.min(24, band * 0.6);
  const y = (minor: number) => MARGIN.top + plotHeight - (minor / top) * plotHeight;
  const showCaps = band >= 44;
  const labelEvery = Math.max(1, Math.ceil(40 / Math.max(band, 1)));

  return (
    <div className="chart">
      <ul className="legend" aria-label="Categories">
        {series.map((s) => (
          <li key={s.id}>
            <span className="swatch" style={{ background: colourOf(s.name) }} />
            {s.name}
          </li>
        ))}
      </ul>

      <div ref={boxRef} onMouseLeave={() => setHover(null)} style={{ position: "relative" }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="group"
            aria-label="Spending each month, split by category. The table below has the same figures."
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  className={tick === 0 ? "baseline" : "grid"}
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick) + 0.5}
                  y2={y(tick) + 0.5}
                />
                <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                  {shortAmount(tick)}
                </text>
              </g>
            ))}

            {months.map((month, column) => {
              const x = MARGIN.left + column * band + (band - barWidth) / 2;
              const parts = monthParts(month);
              const showYear = column === 0 || month.endsWith("-01");
              const stacked = series.filter((s) => value(s.id, month) > 0);
              let below = 0;

              return (
                <g key={month}>
                  {stacked.map((s, index) => {
                    const v = value(s.id, month);
                    const bottom = y(below) - (index > 0 ? GAP : 0);
                    below += v;
                    const segmentTop = y(below);
                    const height = Math.max(1, bottom - segmentTop);
                    const isTop = index === stacked.length - 1;
                    const show = () =>
                      setHover({
                        x: x + barWidth / 2,
                        y: segmentTop,
                        category: s.name,
                        month,
                        value: v,
                      });
                    const shared = {
                      className:
                        hover?.category === s.name && hover.month === month
                          ? "segment lift"
                          : "segment",
                      fill: colourOf(s.name),
                      tabIndex: 0,
                      "aria-label": `${s.name}, ${parts.name} ${parts.year}: ${formatMinor(v, currency)}`,
                      onMouseEnter: show,
                      onFocus: show,
                      onBlur: () => setHover(null),
                    };
                    return isTop ? (
                      <path
                        key={s.id}
                        d={topRounded(x, bottom - height, barWidth, height)}
                        {...shared}
                      />
                    ) : (
                      <rect
                        key={s.id}
                        x={x}
                        y={bottom - height}
                        width={barWidth}
                        height={height}
                        {...shared}
                      />
                    );
                  })}

                  {showCaps && totals[column] > 0 && (
                    <text
                      className="cap"
                      x={x + barWidth / 2}
                      y={y(totals[column]) - 7}
                      textAnchor="middle"
                    >
                      {shortAmount(totals[column])}
                    </text>
                  )}

                  {column % labelEvery === 0 && (
                    <text x={x + barWidth / 2} y={HEIGHT - MARGIN.bottom + 18} textAnchor="middle">
                      {parts.name}
                      {showYear && (
                        <tspan x={x + barWidth / 2} dy="1.25em">
                          {parts.year}
                        </tspan>
                      )}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {hover && (
          <div className="tooltip" style={{ left: hover.x, top: hover.y }} role="presentation">
            <strong>{formatMinor(hover.value, currency)}</strong>
            <span>
              <i style={{ background: colourOf(hover.category) }} />
              {hover.category}, {monthParts(hover.month).name} {monthParts(hover.month).year}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
