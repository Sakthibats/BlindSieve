import type { PDFDocumentProxy } from "pdfjs-dist";
import { useState, type FormEvent } from "react";
import { exampleBank } from "./extract/exampleBank";
import { hsbcSingapore } from "./extract/hsbc";
import type { BankProfile, Check, Extraction } from "./extract/types";
import { browserRecognise } from "./ocr/browserOcr";
import { openPdf, PasswordNeeded } from "./pdf/openPdf";
import { readStatement } from "./readStatement";
import { PagePreview } from "./ui/PagePreview";
import { formatMinor, RowsTable } from "./ui/RowsTable";

const PROFILES: BankProfile[] = [hsbcSingapore, exampleBank];

type State =
  | { kind: "empty" }
  | { kind: "reading"; fileName: string }
  | { kind: "password"; fileName: string; bytes: Uint8Array; incorrect: boolean }
  | { kind: "read"; fileName: string; doc: PDFDocumentProxy; extraction: Extraction }
  | { kind: "failed"; fileName: string; message: string };

export function App() {
  const [state, setState] = useState<State>({ kind: "empty" });
  const [profile, setProfile] = useState<BankProfile>(PROFILES[0]);

  function reset() {
    if (state.kind === "read") void state.doc.loadingTask.destroy();
  }

  async function read(fileName: string, bytes: Uint8Array, password?: string) {
    reset();
    setState({ kind: "reading", fileName });

    let doc: PDFDocumentProxy;
    try {
      doc = await openPdf(bytes, password);
    } catch (error) {
      if (error instanceof PasswordNeeded) {
        setState({ kind: "password", fileName, bytes, incorrect: error.incorrect });
      } else {
        setState({
          kind: "failed",
          fileName,
          message: "This file couldn't be opened as a PDF. Choose a statement PDF from your bank.",
        });
      }
      return;
    }

    try {
      const extraction = await readStatement(doc, profile, browserRecognise);
      setState({ kind: "read", fileName, doc, extraction });
    } catch {
      setState({
        kind: "failed",
        fileName,
        message: "This statement couldn't be read. Reload the page and try again.",
      });
    }
  }

  function onBank(id: string) {
    reset();
    setProfile(PROFILES.find((p) => p.id === id) ?? PROFILES[0]);
    setState({ kind: "empty" });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    await read(file.name, new Uint8Array(await file.arrayBuffer()));
  }

  function onPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "password") return;
    const password = new FormData(event.currentTarget).get("password");
    void read(state.fileName, state.bytes, typeof password === "string" ? password : "");
  }

  return (
    <div className="app">
      <header className="masthead">
        <h1>BlindSieve</h1>
        <p className="promise">
          Your statement is read here, in this browser. Only its transaction rows would ever be sent
          on, and only after you have seen them.
        </p>
      </header>

      <section className="picker" aria-label="Choose a statement">
        <label className="bank">
          Bank
          <select
            value={profile.id}
            disabled={state.kind === "reading"}
            onChange={(event) => onBank(event.target.value)}
          >
            {PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="button">
          {state.kind === "empty" ? "Choose a statement PDF" : "Choose another statement"}
          <input
            type="file"
            accept="application/pdf"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
        </label>
      </section>

      {state.kind === "reading" && (
        <p role="status">
          Reading {state.fileName}…
          {profile.source.kind === "ocr" &&
            " This statement is read as an image, which takes a few seconds."}
        </p>
      )}

      {state.kind === "failed" && (
        <p role="alert" className="problem">
          {state.message}
        </p>
      )}

      {state.kind === "password" && (
        <form className="password" onSubmit={onPassword}>
          <label htmlFor="password">
            {state.incorrect
              ? "That password didn't open the file. Try again."
              : `${state.fileName} is password-protected. The password is used only in this browser.`}
          </label>
          <div className="password-row">
            <input id="password" name="password" type="password" autoComplete="off" autoFocus />
            <button type="submit" className="button">
              Open statement
            </button>
          </div>
        </form>
      )}

      {state.kind === "read" && (
        <Result doc={state.doc} extraction={state.extraction} profile={profile} />
      )}
    </div>
  );
}

interface ResultProps {
  doc: PDFDocumentProxy;
  extraction: Extraction;
  profile: BankProfile;
}

function Result({ doc, extraction, profile }: ResultProps) {
  const pages = Array.from({ length: doc.numPages }, (_, index) => index + 1);

  if (extraction.rows.length === 0) {
    return (
      <p role="alert" className="problem">
        No transactions found. Check that this is a {profile.name} statement, or choose another
        bank. Nothing has been sent.
      </p>
    );
  }

  return (
    <main className="result">
      <section className="preview" aria-label="Redacted preview">
        <h2>What we keep from your statement</h2>
        <p className="note">Everything covered stays on this device.</p>
        {pages.map((pageNumber) => (
          <PagePreview
            key={pageNumber}
            doc={doc}
            pageNumber={pageNumber}
            kept={extraction.kept}
          />
        ))}
      </section>

      <section className="send" aria-label="Data to send">
        <h2>
          {extraction.rows.length} transactions to send
        </h2>
        <TotalsCheck checks={extraction.checks} currency={profile.currency} />
        <RowsTable rows={extraction.rows} />
        <details>
          <summary>Show the exact data</summary>
          <pre>{JSON.stringify(extraction.rows, null, 2)}</pre>
        </details>
        <button type="button" className="button" disabled aria-describedby="send-status">
          Send to BlindSieve
        </button>
        <p id="send-status" className="note">
          Sending isn't built yet, so nothing has left this device.
        </p>
      </section>
    </main>
  );
}

function TotalsCheck({ checks, currency }: { checks: Check[] | null; currency: string }) {
  if (!checks) {
    return (
      <p className="check warn" role="status">
        This statement's totals couldn't be found, so these rows haven't been checked. Compare them
        with your statement before sending.
      </p>
    );
  }
  const failed = checks.filter((check) => !check.ok);
  if (failed.length === 0) {
    return (
      <p className="check ok" role="status">
        These rows add up to the statement's own totals.
      </p>
    );
  }
  return (
    <div className="check warn" role="alert">
      <p>
        These rows don't add up to the statement's totals, so an amount may have been misread.
        Compare each row with your statement before sending.
      </p>
      <ul>
        {failed.map((check) => (
          <li key={check.label}>
            {check.label}: statement {formatMinor(check.expectedMinor, currency)}, rows{" "}
            {formatMinor(check.foundMinor, currency)}
          </li>
        ))}
      </ul>
    </div>
  );
}
