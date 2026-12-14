import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { formatMinor } from "./RowsTable";

/**
 * One fixed colour per category, so a category keeps its colour whatever else is shown.
 * Checked as a set on white (dataviz validator): passes, with colour-blind separation in the
 * 6–8 band, so segments keep a 2px gap and every value is also written out in a list or table.
 */
const COLOURS: Record<string, string> = {
  Groceries: "#3a5fe0",
  Dining: "#f06f5a",
  Transport: "#1f9bbd",
  Shopping: "#e8a317",
  Subscriptions: "#e46aa8",
  Bills: "#16a37a",
  Travel: "#7a5af0",
  Health: "#c2410c",
};
const OTHER = "#9aa0bd";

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
  selected: string | null;
  onSelect: (month: string) => void;
}

const HEIGHT = 280;
const MARGIN = { top: 26, right: 4, bottom: 40, left: 48 };
const GAP = 2;
const RADIUS = 6;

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

export function monthParts(month: string): { name: string; year: string } {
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

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

interface Hover {
  x: number;
  y: number;
  category: string;
  month: string;
  value: number;
}

export function SpendingChart({ months, series, amount, currency, selected, onSelect }: Props) {
  const [boxRef, width] = useWidth();
  const [hover, setHover] = useState<Hover | null>(null);

  // Refunds can make a category negative for a month; the chart shows only spending, and the
  // list and table keep the exact figures.
  const value = (id: number, month: string) => Math.max(0, amount(id, month));
  const totals = months.map((m) => series.reduce((sum, s) => sum + value(s.id, m), 0));
  const max = Math.max(...totals, 100);
  const step = niceStep(max, 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = months.length ? plotWidth / months.length : 0;
  const barWidth = Math.min(28, band * 0.56);
  const y = (minor: number) => MARGIN.top + plotHeight - (minor / top) * plotHeight;
  const showCaps = band >= 44;
  const labelEvery = Math.max(1, Math.ceil(40 / Math.max(band, 1)));

  return (
    <div className="chart">
      <ul className="legend" aria-label="Categories">
        {series.map((s) => (
          <li key={s.id}>
            <span className="dot" style={{ background: colourOf(s.name) }} />
            {s.name}
          </li>
        ))}
      </ul>

      <div ref={boxRef} className="plot" onMouseLeave={() => setHover(null)}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="group"
            aria-label="Spending each month, split by category. Choose a month to see its details."
          >
            {months.map((month, column) => (
              <rect
                key={month}
                className={month === selected ? "band selected" : "band"}
                x={MARGIN.left + column * band + 3}
                y={MARGIN.top - 20}
                width={Math.max(0, band - 6)}
                height={plotHeight + 20 + 34}
                rx={14}
                onClick={() => onSelect(month)}
              />
            ))}

            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  className={tick === 0 ? "baseline" : "grid"}
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick) + 0.5}
                  y2={y(tick) + 0.5}
                />
                <text x={MARGIN.left - 10} y={y(tick)} dy="0.32em" textAnchor="end">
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
                <g key={month} className="hit" onClick={() => onSelect(month)}>
                  <g className="column" style={{ animationDelay: `${column * 60}ms` }}>
                    {stacked.map((s, index) => {
                      const v = value(s.id, month);
                      const bottom = y(below) - (index > 0 ? GAP : 0);
                      below += v;
                      const segmentTop = y(below);
                      const height = Math.max(1, bottom - segmentTop);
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
                        onKeyDown: (event: KeyboardEvent) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            onSelect(month);
                          }
                        },
                      };
                      return index === stacked.length - 1 ? (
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
                  </g>

                  {showCaps && totals[column] > 0 && (
                    <text
                      className="cap"
                      x={x + barWidth / 2}
                      y={y(totals[column]) - 8}
                      textAnchor="middle"
                    >
                      {shortAmount(totals[column])}
                    </text>
                  )}

                  {column % labelEvery === 0 && (
                    <text
                      className={month === selected ? "month selected" : "month"}
                      x={x + barWidth / 2}
                      y={HEIGHT - MARGIN.bottom + 20}
                      textAnchor="middle"
                    >
                      {parts.name}
                      {showYear && (
                        <tspan x={x + barWidth / 2} dy="1.2em">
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

const GHOST = [0.42, 0.62, 0.5, 0.78, 0.58, 0.7];

/** Placeholder columns before any statement is added. They show no data. */
export function EmptyChart() {
  const [boxRef, width] = useWidth();
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = width / GHOST.length;
  const barWidth = Math.min(28, band * 0.56);

  return (
    <div ref={boxRef} className="plot empty-plot">
      {width > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <line
              key={i}
              className="grid"
              x1={0}
              x2={width}
              y1={MARGIN.top + (plotHeight / 3) * i + 0.5}
              y2={MARGIN.top + (plotHeight / 3) * i + 0.5}
            />
          ))}
          {GHOST.map((share, i) => {
            const height = plotHeight * share;
            return (
              <path
                key={i}
                className="ghost"
                style={{ animationDelay: `${i * 140}ms` }}
                d={topRounded(
                  i * band + (band - barWidth) / 2,
                  MARGIN.top + plotHeight - height,
                  barWidth,
                  height,
                )}
              />
            );
          })}
        </svg>
      )}
      <p>Your monthly spending will show up here.</p>
    </div>
  );
}
