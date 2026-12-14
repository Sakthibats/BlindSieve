import { useEffect, useRef, useState } from "react";
import { AddStatement } from "./ui/AddStatement";
import { Logo, PlusIcon, ShieldIcon } from "./ui/art";
import { Dashboard } from "./ui/Dashboard";

export function App() {
  const [adding, setAdding] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (adding && !dialog.open) dialog.showModal();
    if (!adding && dialog.open) dialog.close();
  }, [adding]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span>BlindSieve</span>
        </div>
        <div className="topbar-actions">
          <button type="button" className="pill-button" onClick={() => setAdding(true)}>
            <span className="long">Add a statement</span>
            <span className="short">Add</span>
            <span className="pill-icon">
              <PlusIcon size={16} />
            </span>
          </button>
          <div className="account" title="Only you use this BlindSieve for now">
            <span className="avatar me" aria-hidden="true">
              Me
            </span>
            <span className="account-text">
              <strong>Just me</strong>
              <small>
                <ShieldIcon size={12} /> Private
              </small>
            </span>
          </div>
        </div>
      </header>

      <Dashboard refreshKey={refreshKey} onAdd={() => setAdding(true)} />

      <dialog
        ref={dialogRef}
        className="add-dialog"
        aria-labelledby="add-title"
        onClose={() => setAdding(false)}
      >
        {adding && (
          <AddStatement
            onSent={() => setRefreshKey((key) => key + 1)}
            onClose={() => setAdding(false)}
          />
        )}
      </dialog>
    </div>
  );
}
