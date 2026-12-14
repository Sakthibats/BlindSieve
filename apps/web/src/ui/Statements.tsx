import type { StatementSummary, Transaction } from "@blindsieve/shared";
import { useRef, useState } from "react";
import { api } from "../api";
import { formatMinor, RowsTable } from "./RowsTable";

// All statements are in one currency for now (see the multi-currency open question).
const CURRENCY = "SGD";

export function day(date: string, withYear: boolean): string {
  return new Date(date.length === 10 ? `${date}T00:00:00Z` : date).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: withYear ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

function period(s: StatementSummary): string {
  return `${day(s.periodStart, false)} – ${day(s.periodEnd, true)}`;
}

function transactions(count: number): string {
  return `${count} ${count === 1 ? "transaction" : "transactions"}`;
}

interface Props {
  list: StatementSummary[];
  onDeleted: (id: string) => void;
}

/** Saved statements: review the rows kept from each, or delete one with its transactions. */
export function StatementList({ list, onDeleted }: Props) {
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  function toggleReview(s: StatementSummary) {
    if (reviewing === s.id) {
      setReviewing(null);
      return;
    }
    setReviewing(s.id);
    setRows(null);
    api.statementRows(s.id).then(setRows, () => {
      setReviewing(null);
      setMessage({ ok: false, text: "Couldn't load that statement's rows. Try again." });
    });
  }

  async function remove(s: StatementSummary) {
    setBusy(true);
    try {
      await api.deleteStatement(s.id);
      setMessage({ ok: true, text: `Deleted ${s.cardLabel}, ${period(s)}, and its ${transactions(s.transactionCount)}.` });
      onDeleted(s.id);
      messageRef.current?.focus();
    } catch {
      setMessage({ ok: false, text: "Couldn't delete that statement, so nothing changed. Try again." });
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  return (
    <>
      <div className="statements-head">
        <p className="note">
          Deleting a statement deletes its transactions too. To add one again, delete it first.
        </p>
        <div role="status" ref={messageRef} tabIndex={-1}>
          {message && <p className={message.ok ? "status good" : "status bad"}>{message.text}</p>}
        </div>
      </div>

      {list.length === 0 ? (
        <p className="note">No statements saved.</p>
      ) : (
        <ul className="statement-list">
          {list.map((s) => (
            <li key={s.id}>
              <span className="what">
                <span className="description">{s.cardLabel}</span>
                <span className="when">
                  {period(s)}. Added {day(s.uploadedAt, true)}.
                </span>
              </span>
              <span className="statement-count">
                <span className="money">{formatMinor(s.totalMinor, CURRENCY)}</span>
                <span className="when">{transactions(s.transactionCount)}</span>
              </span>
              <span className="statement-actions">
                <button
                  type="button"
                  className="text-button"
                  aria-expanded={reviewing === s.id}
                  aria-label={`Review ${s.cardLabel}, ${period(s)}`}
                  onClick={() => toggleReview(s)}
                >
                  {reviewing === s.id ? "Hide" : "Review"}
                </button>
                <button
                  type="button"
                  className="text-button delete"
                  aria-label={`Delete ${s.cardLabel}, ${period(s)}`}
                  disabled={busy}
                  onClick={() => {
                    setMessage(null);
                    setConfirming(s.id);
                  }}
                >
                  Delete
                </button>
              </span>

              {confirming === s.id && (
                <div className="confirm" role="group" aria-label={`Delete ${s.cardLabel}, ${period(s)}`}>
                  <p>
                    Delete this statement and its {transactions(s.transactionCount)}?
                    {s.userCategorised > 0
                      ? s.userCategorised === 1
                        ? " The category you changed on one of them goes too."
                        : ` The ${s.userCategorised} categories you changed on them go too.`
                      : ""}
                  </p>
                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="pill-button danger"
                      disabled={busy}
                      onClick={() => void remove(s)}
                    >
                      {busy ? "Deleting…" : "Delete statement"}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => setConfirming(null)}
                      autoFocus
                    >
                      Keep it
                    </button>
                  </div>
                </div>
              )}

              {reviewing === s.id && (
                <div className="review">
                  {rows === null ? (
                    <p className="note">Loading the rows…</p>
                  ) : (
                    <>
                      <p className="note">
                        The rows saved from this statement. The PDF itself was never uploaded.
                      </p>
                      <div className="scroll">
                        <RowsTable rows={rows} />
                      </div>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
