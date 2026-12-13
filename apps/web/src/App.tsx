import type { PDFDocumentProxy } from "pdfjs-dist";
import { useState, type FormEvent } from "react";
import { exampleBank } from "./extract/exampleBank";
import { extractRows } from "./extract/extract";
import type { Extraction } from "./extract/types";
import { openPdf, PasswordNeeded } from "./pdf/openPdf";
import { readTextItems } from "./pdf/readTextItems";
import { PagePreview } from "./ui/PagePreview";
import { RowsTable } from "./ui/RowsTable";

// Only one bank is supported so far.
const profile = exampleBank;

type State =
  | { kind: "empty" }
  | { kind: "reading"; fileName: string }
  | { kind: "password"; fileName: string; bytes: Uint8Array; incorrect: boolean }
  | { kind: "read"; fileName: string; doc: PDFDocumentProxy; extraction: Extraction }
  | { kind: "failed"; fileName: string; message: string };

export function App() {
  const [state, setState] = useState<State>({ kind: "empty" });

  async function read(fileName: string, bytes: Uint8Array, password?: string) {
    if (state.kind === "read") void state.doc.loadingTask.destroy();
    setState({ kind: "reading", fileName });
    try {
      const doc = await openPdf(bytes, password);
      const extraction = extractRows(await readTextItems(doc), profile);
      setState({ kind: "read", fileName, doc, extraction });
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
    }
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
        <label className="button">
          {state.kind === "empty" ? "Choose a statement PDF" : "Choose another statement"}
          <input
            type="file"
            accept="application/pdf"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
        </label>
        <p className="hint">Reads {profile.name} statements.</p>
      </section>

      {state.kind === "reading" && <p role="status">Reading {state.fileName}…</p>}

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

      {state.kind === "read" && <Result doc={state.doc} extraction={state.extraction} />}
    </div>
  );
}

function Result({ doc, extraction }: { doc: PDFDocumentProxy; extraction: Extraction }) {
  const pages = Array.from({ length: doc.numPages }, (_, index) => index + 1);

  if (extraction.rows.length === 0) {
    return (
      <p role="alert" className="problem">
        No transactions found. This might not be a {profile.name} statement. Nothing has been sent.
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
