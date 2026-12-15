import type { Category, MonthlyTotal, Transaction } from "@blindsieve/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import {
  ArrowIcon,
  CheckIcon,
  ChevronLeft,
  ChevronRight,
  PlusIcon,
  ShieldIcon,
  Sieve,
  Squiggle,
} from "./art";
import { formatMinor } from "./RowsTable";
import { colourOf, EmptyChart, monthParts, SpendingChart } from "./SpendingChart";

// All statements are in one currency for now (see the multi-currency open question).
const CURRENCY = "SGD";
const CREDITS = "Payments and credits";

function monthName(month: string): string {
  const { name, year } = monthParts(month);
  return `${name} ${year}`;
}

function dayName(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** A first guess at a rule's pattern: the description's first two words, usually the merchant. */
function guessPattern(description: string): string {
  return description.split(/\s+/).slice(0, 2).join(" ");
}

/** After the user changes a row's category: the offer to save a rule, then what it did. */
interface RuleOffer {
  rowId: string;
  categoryId: number;
  /** Rows the saved rule moved, once saved. */
  recategorised?: number;
}

function prefersLessMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Counts up to a number when it changes. */
function useCountUp(target: number, duration = 700): number {
  const [shown, setShown] = useState(target);
  const from = useRef(0);
  useEffect(() => {
    if (prefersLessMotion()) {
      setShown(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const begin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(Math.round(begin + (target - begin) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      from.current = target;
    };
  }, [target, duration]);
  return shown;
}

interface Props {
  refreshKey: number;
  onAdd: () => void;
}

export function Dashboard({ refreshKey, onAdd }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [totals, setTotals] = useState<MonthlyTotal[] | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [offer, setOffer] = useState<RuleOffer | null>(null);

  const loadTotals = useCallback(async (jumpToLatest: boolean) => {
    try {
      const [all, monthly] = await Promise.all([api.categories(), api.monthly("2000-01", "2099-12")]);
      setCategories(all);
      setTotals(monthly);
      const latest = monthly.map((t) => t.month).sort().at(-1) ?? null;
      setMonth((current) => (jumpToLatest || !current ? latest : current));
      setProblem(null);
    } catch {
      setProblem("Couldn't load your spending. Check that the BlindSieve server is running.");
      setTotals((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    void loadTotals(true);
  }, [loadTotals, refreshKey]);

  useEffect(() => {
    setOffer(null);
    if (!month) {
      setRows(null);
      return;
    }
    api.transactions(month).then(setRows, () => setProblem("Couldn't load that month."));
  }, [month, refreshKey]);

  async function changeCategory(row: Transaction, categoryId: number) {
    setRows((current) =>
      (current ?? []).map((r) =>
        r.id === row.id ? { ...r, categoryId, categorySource: "user" } : r,
      ),
    );
    try {
      await api.setCategory(row.id, categoryId);
      setOffer({ rowId: row.id, categoryId });
      await loadTotals(false);
    } catch {
      setProblem("Couldn't save that category. Try again.");
    }
  }

  async function saveRule(pattern: string) {
    if (!offer || !month) return;
    try {
      const { recategorised } = await api.saveRule(pattern, offer.categoryId);
      setOffer({ ...offer, recategorised });
      setRows(await api.transactions(month));
      await loadTotals(false);
    } catch {
      setProblem("Couldn't save that rule. Try again.");
    }
  }

  const months = [...new Set((totals ?? []).map((t) => t.month))].sort();
  const empty = months.length === 0;
  const amount = (categoryId: number | null, m: string) =>
    (totals ?? []).find((t) => t.categoryId === categoryId && t.month === m)?.amountMinor ?? 0;
  const used = categories.filter((c) => (totals ?? []).some((t) => t.categoryId === c.id));
  const spending = used.filter((c) => c.name !== CREDITS);
  const credits = used.filter((c) => c.name === CREDITS);
  const spentIn = (m: string) => spending.reduce((sum, c) => sum + amount(c.id, m), 0);
  const index = month ? months.indexOf(month) : -1;
  const previous = index > 0 ? months[index - 1] : null;

  return (
    <main className="dashboard" aria-busy={totals === null}>
      {problem && (
        <p className="status bad span-all" role="alert">
          {problem}
        </p>
      )}

      <Summary
        month={month}
        spent={month ? spentIn(month) : 0}
        previous={previous ? spentIn(previous) : null}
        previousMonth={previous}
        credits={month ? credits.reduce((sum, c) => sum + amount(c.id, month), 0) : 0}
        shares={month ? spending.map((c) => ({ name: c.name, value: amount(c.id, month) })) : []}
        canBack={index > 0}
        canForward={index >= 0 && index < months.length - 1}
        onBack={() => setMonth(months[index - 1])}
        onForward={() => setMonth(months[index + 1])}
        onAdd={onAdd}
        loading={totals === null}
        rows={rows ?? []}
      />

      <Privacy />

      <section className="card chart-card" aria-labelledby="chart-title">
        <ChartCard
          empty={empty}
          months={months}
          spending={spending}
          credits={credits}
          amount={amount}
          spentIn={spentIn}
          month={month}
          onSelect={setMonth}
        />
      </section>

      <section className="card breakdown" aria-labelledby="breakdown-title">
        <div className="card-head">
          <h2 id="breakdown-title">Where it went{month ? ` in ${monthParts(month).name}` : ""}</h2>
        </div>
        <Breakdown
          items={month ? spending.map((c) => ({ name: c.name, value: amount(c.id, month) })) : []}
        />
      </section>

      <section className="card transactions" aria-labelledby="transactions-title">
        <div className="card-head">
          <h2 id="transactions-title">Transactions</h2>
          {month && <span className="pill-label">{monthName(month)}</span>}
        </div>
        <Transactions
          rows={empty ? [] : rows}
          categories={categories}
          onChange={(row, id) => void changeCategory(row, id)}
          offer={offer}
          onSaveRule={saveRule}
          onDismissRule={() => setOffer(null)}
          onAdd={onAdd}
        />
      </section>
    </main>
  );
}

interface SummaryProps {
  month: string | null;
  spent: number;
  previous: number | null;
  previousMonth: string | null;
  credits: number;
  shares: { name: string; value: number }[];
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onAdd: () => void;
  loading: boolean;
  rows: Transaction[];
}

function Summary(props: SummaryProps) {
  const shown = useCountUp(props.spent);
  const positive = props.shares.filter((s) => s.value > 0);
  const sum = positive.reduce((total, s) => total + s.value, 0);
  const change =
    props.previous && props.previous > 0
      ? Math.round(((props.spent - props.previous) / props.previous) * 100)
      : null;
  const top = [...positive].sort((a, b) => b.value - a.value)[0];
  const purchases = props.rows.filter((r) => r.amountMinor > 0);
  const biggest = purchases.reduce<Transaction | null>(
    (best, r) => (!best || r.amountMinor > best.amountMinor ? r : best),
    null,
  );

  return (
    <section className="card summary" aria-labelledby="summary-title">
      <div className="summary-deco" aria-hidden="true">
        <Squiggle />
        <span className="deco-ring" />
        <span className="deco-dot" />
      </div>

      <div className="card-head">
        <h2 id="summary-title">{props.month ? "Spent in" : "Your spending"}</h2>
        {props.month && (
          <div className="month-switch">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous month"
              disabled={!props.canBack}
              onClick={props.onBack}
            >
              <ChevronLeft />
            </button>
            <span aria-live="polite">{monthName(props.month)}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Next month"
              disabled={!props.canForward}
              onClick={props.onForward}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>

      {props.month ? (
        <>
          <p className="big-number" aria-label={formatMinor(props.spent, CURRENCY)}>
            <span aria-hidden="true">{formatMinor(shown, CURRENCY)}</span>
          </p>
          <p className="summary-meta">
            {change === null ? (
              <span className="tag">First month here</span>
            ) : (
              <span className={change > 0 ? "tag up" : "tag down"}>
                {change > 0 ? "▲" : "▼"}{" "}
                {change >= 1000 ? "Over 10×" : `${Math.abs(change)}% vs`}{" "}
                {monthParts(props.previousMonth!).name}
              </span>
            )}
            {props.credits !== 0 && (
              <span>Payments and credits {formatMinor(props.credits, CURRENCY)}</span>
            )}
          </p>
          {sum > 0 && (
            <div className="share-bar" aria-hidden="true">
              {positive.map((s) => (
                <span
                  key={s.name}
                  style={{ flexGrow: s.value, background: colourOf(s.name) }}
                  title={s.name}
                />
              ))}
            </div>
          )}
          <dl className="mini-stats">
            <div>
              <dt>Top category</dt>
              <dd>
                {top ? (
                  <>
                    <span className="dot" style={{ background: colourOf(top.name) }} />
                    {top.name}
                  </>
                ) : (
                  "None"
                )}
              </dd>
            </div>
            <div>
              <dt>Purchases</dt>
              <dd>{purchases.length}</dd>
            </div>
            <div>
              <dt>Biggest</dt>
              <dd>{biggest ? formatMinor(biggest.amountMinor, biggest.currency) : "None"}</dd>
            </div>
          </dl>
        </>
      ) : (
        <>
          <p className="big-number muted" aria-hidden={props.loading}>
            {formatMinor(0, CURRENCY)}
          </p>
          <p className="summary-meta">
            {props.loading
              ? "Loading your spending…"
              : "Add your first statement to see where your money goes each month."}
          </p>
          {!props.loading && (
            <button type="button" className="pill-button" onClick={props.onAdd}>
              Add a statement
              <span className="pill-icon">
                <PlusIcon size={16} />
              </span>
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Privacy() {
  return (
    <section className="card privacy" aria-labelledby="privacy-title">
      <div className="seal" aria-hidden="true">
        <ShieldIcon size={30} />
      </div>
      <h2 id="privacy-title">Your statement stays on this device</h2>
      <ul>
        <li>
          <CheckIcon size={16} /> Read here, in this browser
        </li>
        <li>
          <CheckIcon size={16} /> Name, address and card number left behind
        </li>
        <li>
          <CheckIcon size={16} /> Only dates, descriptions and amounts are saved
        </li>
      </ul>
    </section>
  );
}

interface ChartCardProps {
  empty: boolean;
  months: string[];
  spending: Category[];
  credits: Category[];
  amount: (categoryId: number | null, month: string) => number;
  spentIn: (month: string) => number;
  month: string | null;
  onSelect: (month: string) => void;
}

function ChartCard(props: ChartCardProps) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const { months, amount } = props;

  return (
    <>
      <div className="card-head">
        <h2 id="chart-title">Each month</h2>
        {!props.empty && (
          <div className="segmented" role="group" aria-label="Show as">
            <button
              type="button"
              aria-pressed={view === "chart"}
              onClick={() => setView("chart")}
            >
              Chart
            </button>
            <button
              type="button"
              aria-pressed={view === "table"}
              onClick={() => setView("table")}
            >
              Table
            </button>
          </div>
        )}
      </div>

      {props.empty ? (
        <EmptyChart />
      ) : view === "chart" ? (
        <SpendingChart
          months={months}
          series={props.spending}
          amount={amount}
          currency={CURRENCY}
          selected={props.month}
          onSelect={props.onSelect}
        />
      ) : (
        <div className="scroll">
          <table className="totals">
            <thead>
              <tr>
                <th scope="col">Category</th>
                {months.map((m) => (
                  <th scope="col" key={m} className="amount">
                    {monthName(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.spending.map((c) => (
                <tr key={c.id}>
                  <th scope="row">
                    <span className="dot" style={{ background: colourOf(c.name) }} />
                    {c.name}
                  </th>
                  {months.map((m) => (
                    <td key={m} className="amount">
                      {amount(c.id, m) ? formatMinor(amount(c.id, m), CURRENCY) : ""}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="sum">
                <th scope="row">Total spent</th>
                {months.map((m) => (
                  <td key={m} className="amount">
                    {formatMinor(props.spentIn(m), CURRENCY)}
                  </td>
                ))}
              </tr>
              {props.credits.map((c) => (
                <tr key={c.id} className="aside">
                  <th scope="row">{c.name}</th>
                  {months.map((m) => (
                    <td key={m} className="amount credit">
                      {amount(c.id, m) ? formatMinor(amount(c.id, m), CURRENCY) : ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Breakdown({ items }: { items: { name: string; value: number }[] }) {
  const shown = items.filter((i) => i.value !== 0).sort((a, b) => b.value - a.value);
  const largest = Math.max(1, ...shown.map((i) => i.value));

  if (shown.length === 0) {
    return (
      <ul className="bars placeholder" aria-label="No categories yet">
        {[0.8, 0.55, 0.4, 0.25].map((w, i) => (
          <li key={i}>
            <span className="bar-label">
              <span className="dot" />
              <span className="ghost-text" style={{ width: `${30 + w * 30}%` }} />
            </span>
            <span className="track">
              <span style={{ width: `${w * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="bars">
      {shown.map((item, i) => (
        <li key={item.name}>
          <span className="bar-label">
            <span className="dot" style={{ background: colourOf(item.name) }} />
            {item.name}
            <strong>{formatMinor(item.value, CURRENCY)}</strong>
          </span>
          <span className="track" aria-hidden="true">
            <span
              style={{
                width: `${(Math.max(0, item.value) / largest) * 100}%`,
                background: colourOf(item.name),
                animationDelay: `${i * 70}ms`,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

interface TransactionsProps {
  rows: Transaction[] | null;
  categories: Category[];
  onChange: (row: Transaction, categoryId: number) => void;
  offer: RuleOffer | null;
  onSaveRule: (pattern: string) => Promise<void>;
  onDismissRule: () => void;
  onAdd: () => void;
}

function Transactions(props: TransactionsProps) {
  const { rows, categories, onChange, offer, onAdd } = props;
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));

  if (!rows || rows.length === 0) {
    return (
      <div className="empty-list">
        <Sieve size={150} />
        <div>
          <p className="empty-title">Nothing here yet</p>
          <p className="note">
            Add a statement and its transactions land here, ready to sort into categories.
          </p>
          <button type="button" className="text-button" onClick={onAdd}>
            Add a statement <ArrowIcon size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <ul className="ledger">
      {rows.map((row, i) => {
        const category = row.categoryId === null ? "Other" : (nameOf.get(row.categoryId) ?? "Other");
        return (
          <li key={row.id} style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
            <span className="avatar" style={{ background: colourOf(category) }} aria-hidden="true">
              {row.description.slice(0, 1)}
            </span>
            <span className="what">
              <span className="description">{row.description}</span>
              <span className="when">{dayName(row.date)}</span>
            </span>
            <span className="select-wrap">
              <select
                className="select small"
                aria-label={`Category for ${row.description}`}
                value={row.categoryId ?? ""}
                onChange={(event) => onChange(row, Number(event.target.value))}
              >
                {row.categoryId === null && <option value="">Uncategorised</option>}
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </span>
            <span className={row.amountMinor < 0 ? "money credit" : "money"}>
              {formatMinor(row.amountMinor, row.currency)}
            </span>
            {offer?.rowId === row.id && (
              <SaveRule
                key={offer.categoryId}
                description={row.description}
                category={nameOf.get(offer.categoryId) ?? "Other"}
                recategorised={offer.recategorised}
                onSave={props.onSaveRule}
                onDismiss={props.onDismissRule}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface SaveRuleProps {
  description: string;
  category: string;
  recategorised?: number;
  onSave: (pattern: string) => Promise<void>;
  onDismiss: () => void;
}

/** Offers to sort every description containing a pattern into the chosen category. */
function SaveRule({ description, category, recategorised, onSave, onDismiss }: SaveRuleProps) {
  const [pattern, setPattern] = useState(() => guessPattern(description));
  const [saving, setSaving] = useState(false);

  if (recategorised !== undefined) {
    const others = recategorised === 1 ? "1 other transaction" : `${recategorised} other transactions`;
    return (
      <p className="rule-offer" role="status">
        <CheckIcon size={16} />
        {recategorised === 0
          ? "Rule saved. New statements will use it."
          : `Rule saved. It moved ${others} to ${category}, and new statements will use it.`}
      </p>
    );
  }

  return (
    <form
      className="rule-offer"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        await onSave(pattern.trim());
        setSaving(false);
      }}
    >
      <label htmlFor="rule-pattern">Always put descriptions containing</label>
      <input
        id="rule-pattern"
        className="input"
        value={pattern}
        maxLength={60}
        spellCheck={false}
        onChange={(event) => setPattern(event.target.value)}
      />
      <span>in {category}?</span>
      <span className="rule-actions">
        <button type="submit" className="pill-button" disabled={saving || pattern.trim().length < 3}>
          Save rule
        </button>
        <button type="button" className="text-button" onClick={onDismiss}>
          No thanks
        </button>
      </span>
    </form>
  );
}
