import type { StatementSummary } from "@blindsieve/shared";
import { useEffect, useState } from "react";
import { api } from "../api";
import { CloseIcon } from "./art";
import { day, StatementList } from "./Statements";

function monthYear(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

interface Props {
  onDeleted: () => void;
  onClose: () => void;
}

/** The user's own corner: what they have saved, and their statements to review or delete. */
export function Account({ onDeleted, onClose }: Props) {
  const [tab, setTab] = useState<"overview" | "statements">("overview");
  const [list, setList] = useState<StatementSummary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    api.statements().then(setList, () => {
      setList([]);
      setProblem("Couldn't load your statements. Check that the BlindSieve server is running.");
    });
  }, []);

  return (
    <div className="sheet">
      <header className="sheet-head">
        <div className="account-head">
          <span className="avatar me" aria-hidden="true">
            Me
          </span>
          <div>
            <h2 id="account-title">Just me</h2>
            <p className="note">Only you use this BlindSieve for now.</p>
          </div>
        </div>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>

      <div className="segmented" role="group" aria-label="Show">
        <button type="button" aria-pressed={tab === "overview"} onClick={() => setTab("overview")}>
          Overview
        </button>
        <button
          type="button"
          aria-pressed={tab === "statements"}
          onClick={() => setTab("statements")}
        >
          Statements{list ? ` (${list.length})` : ""}
        </button>
      </div>

      {problem && (
        <p className="status bad" role="alert">
          {problem}
        </p>
      )}

      {list === null ? (
        <p className="note">Loading…</p>
      ) : tab === "overview" ? (
        <Overview list={list} onReview={() => setTab("statements")} />
      ) : (
        <StatementList
          list={list}
          onDeleted={(id) => {
            setList((current) => (current ?? []).filter((s) => s.id !== id));
            onDeleted();
          }}
        />
      )}
    </div>
  );
}

function Overview({ list, onReview }: { list: StatementSummary[]; onReview: () => void }) {
  if (list.length === 0) {
    return <p className="note">No statements saved yet. Add one and your numbers show up here.</p>;
  }

  const sum = (pick: (s: StatementSummary) => number) => list.reduce((n, s) => n + pick(s), 0);
  const starts = list.map((s) => s.periodStart).sort();
  const ends = list.map((s) => s.periodEnd).sort();
  const added = list.map((s) => s.uploadedAt).sort();
  const [from, to] = [monthYear(starts[0]), monthYear(ends.at(-1)!)];
  const stats: [string, string | number][] = [
    ["Statements", list.length],
    ["Transactions", sum((s) => s.transactionCount)],
    ["Covering", from === to ? from : `${from} – ${to}`],
    ["Categories you changed", sum((s) => s.userCategorised)],
    ["First added", day(added[0], true)],
    ["Last added", day(added.at(-1)!, true)],
  ];

  return (
    <>
      <dl className="mini-stats account-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="note">
        Saved on the server: each transaction's date, description and amount, and the card names
        you chose. Your statement PDFs never leave this device.
      </p>
      <button type="button" className="text-button" onClick={onReview}>
        Review your statements
      </button>
    </>
  );
}
