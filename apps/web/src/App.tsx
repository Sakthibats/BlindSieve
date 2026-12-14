import { useEffect, useRef, useState } from "react";
import { AddStatement } from "./ui/AddStatement";
import { Account } from "./ui/Account";
import { Logo, PlusIcon, ShieldIcon } from "./ui/art";
import { Dashboard } from "./ui/Dashboard";

export function App() {
  const [open, setOpen] = useState<"add" | "account" | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const refresh = () => setRefreshKey((key) => key + 1);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span>BlindSieve</span>
        </div>
        <div className="topbar-actions">
          <button type="button" className="pill-button" onClick={() => setOpen("add")}>
            <span className="long">Add a statement</span>
            <span className="short">Add</span>
            <span className="pill-icon">
              <PlusIcon size={16} />
            </span>
          </button>
          <button
            type="button"
            className="account"
            aria-haspopup="dialog"
            aria-label="Just me: your account and statements"
            onClick={() => setOpen("account")}
          >
            <span className="avatar me" aria-hidden="true">
              Me
            </span>
            <span className="account-text">
              <strong>Just me</strong>
              <small>
                <ShieldIcon size={12} /> Private
              </small>
            </span>
          </button>
        </div>
      </header>

      <Dashboard refreshKey={refreshKey} onAdd={() => setOpen("add")} />

      <dialog
        ref={dialogRef}
        className={open === "account" ? "add-dialog narrow" : "add-dialog"}
        aria-labelledby={open === "account" ? "account-title" : "add-title"}
        onClose={() => setOpen(null)}
      >
        {open === "add" && <AddStatement onSent={refresh} onClose={() => setOpen(null)} />}
        {open === "account" && <Account onDeleted={refresh} onClose={() => setOpen(null)} />}
      </dialog>
    </div>
  );
}
