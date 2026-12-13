import type { Category, MonthlyTotal, Transaction } from "@blindsieve/shared";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { formatMinor } from "./RowsTable";

// All statements are in one currency for now (see the multi-currency open question).
const CURRENCY = "SGD";
const CREDITS = "Payments and credits";

function monthName(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function Spending({ onAddStatement }: { onAddStatement: () => void }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [totals, setTotals] = useState<MonthlyTotal[] | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [rows, setRows] = useState<Transaction[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const loadTotals = useCallback(async () => {
    try {
      const [all, monthly] = await Promise.all([api.categories(), api.monthly("2000-01", "2099-12")]);
      setCategories(all);
      setTotals(monthly);
      setMonth((current) => current ?? monthly.at(-1)?.month ?? null);
    } catch {
      setProblem("Couldn't load your spending. Check that the BlindSieve server is running.");
    }
  }, []);

  useEffect(() => {
    void loadTotals();
  }, [loadTotals]);

  useEffect(() => {
    if (!month) return;
    api.transactions(month).then(setRows, () => setProblem("Couldn't load that month."));
  }, [month]);

  async function changeCategory(row: Transaction, categoryId: number) {
    setRows((current) =>
      current.map((r) => (r.id === row.id ? { ...r, categoryId, categorySource: "user" } : r)),
    );
    try {
      await api.setCategory(row.id, categoryId);
      await loadTotals();
    } catch {
      setProblem("Couldn't save that category. Try again.");
    }
  }

  if (problem) {
    return (
      <p className="problem" role="alert">
        {problem}
      </p>
    );
  }
  if (!totals) return <p role="status">Loading your spending…</p>;
  if (totals.length === 0) {
    return (
      <section className="empty">
        <p>No statements yet. Add one to see where your money goes each month.</p>
        <button type="button" className="button" onClick={onAddStatement}>
          Add a statement
        </button>
      </section>
    );
  }

  const months = [...new Set(totals.map((t) => t.month))].sort();
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  const amount = (categoryId: number | null, m: string) =>
    totals.find((t) => t.categoryId === categoryId && t.month === m)?.amountMinor ?? 0;
  const used = categories.filter((c) => totals.some((t) => t.categoryId === c.id));
  const spending = used.filter((c) => c.name !== CREDITS);
  const credits = used.filter((c) => c.name === CREDITS);
  const spentIn = (m: string) => spending.reduce((sum, c) => sum + amount(c.id, m), 0);

  return (
    <main className="spending">
      <section aria-label="Spending by category">
        <h2>Spending by category</h2>
        <div className="scroll">
          <table className="rows totals">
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
              {spending.map((c) => (
                <tr key={c.id}>
                  <th scope="row">{c.name}</th>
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
                    {formatMinor(spentIn(m), CURRENCY)}
                  </td>
                ))}
              </tr>
              {credits.map((c) => (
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
      </section>

      <section aria-label="Transactions">
        <div className="section-head">
          <h2>Transactions</h2>
          <label className="bank">
            Month
            <select value={month ?? ""} onChange={(event) => setMonth(event.target.value)}>
              {[...months].reverse().map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <table className="rows">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Description</th>
              <th scope="col">Category</th>
              <th scope="col" className="amount">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="date">{row.date}</td>
                <td>{row.description}</td>
                <td>
                  <select
                    aria-label={`Category for ${row.description}`}
                    value={row.categoryId ?? ""}
                    onChange={(event) => void changeCategory(row, Number(event.target.value))}
                  >
                    {row.categoryId === null && <option value="">Uncategorised</option>}
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {nameOf.get(c.id)}
                      </option>
                    ))}
                  </select>
                </td>
                <td className={row.amountMinor < 0 ? "amount credit" : "amount"}>
                  {formatMinor(row.amountMinor, row.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
