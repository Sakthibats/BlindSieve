import { useState } from "react";
import { AddStatement } from "./ui/AddStatement";
import { Spending } from "./ui/Spending";

type View = "add" | "spending";

/** A dot screen with one row let through: the sieve. */
function Mark() {
  const dots = [];
  for (const y of [3, 9, 21]) {
    for (const x of [3, 9, 15, 21]) dots.push(<circle key={`${x}-${y}`} cx={x} cy={y} r={1.6} />);
  }
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <g fill="#c9d1de">{dots}</g>
      <rect x="1" y="13.5" width="22" height="3" rx="1.5" fill="#2b4acb" />
    </svg>
  );
}

export function App() {
  const [view, setView] = useState<View>("add");

  return (
    <div className="app">
      <header className="masthead">
        <div className="wordmark">
          <Mark />
          BlindSieve
        </div>
        <nav className="views" aria-label="Views">
          <button type="button" aria-current={view === "add"} onClick={() => setView("add")}>
            Add a statement
          </button>
          <button
            type="button"
            aria-current={view === "spending"}
            onClick={() => setView("spending")}
          >
            Spending
          </button>
        </nav>
      </header>

      {view === "add" ? (
        <AddStatement onSent={() => setView("spending")} />
      ) : (
        <Spending onAddStatement={() => setView("add")} />
      )}
    </div>
  );
}
