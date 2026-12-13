import { useState } from "react";
import { AddStatement } from "./ui/AddStatement";
import { Spending } from "./ui/Spending";

type View = "add" | "spending";

export function App() {
  const [view, setView] = useState<View>("add");

  return (
    <div className="app">
      <header className="masthead">
        <h1>BlindSieve</h1>
        <p className="promise">
          Your statement is read here, in this browser. Only its transaction rows are ever sent on,
          and only after you have seen them.
        </p>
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
