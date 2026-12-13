import type { Upload, UploadResult } from "@blindsieve/shared";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useState, type FormEvent } from "react";
import { api } from "../api";
import { exampleBank } from "../extract/exampleBank";
import { hsbcSingapore } from "../extract/hsbc";
import type { BankProfile, Check, Extraction } from "../extract/types";
import { browserRecognise } from "../ocr/browserOcr";
import { openPdf, PasswordNeeded } from "../pdf/openPdf";
import { buildUpload } from "../payload";
import { readStatement } from "../readStatement";
import { PagePreview } from "./PagePreview";
import { formatMinor, RowsTable } from "./RowsTable";

const PROFILES: BankProfile[] = [hsbcSingapore, exampleBank];

type State =
  | { kind: "empty" }
  | { kind: "reading"; fileName: string }
  | { kind: "password"; fileName: string; bytes: Uint8Array; incorrect: boolean }
  | { kind: "read"; fileName: string; doc: PDFDocumentProxy; extraction: Extraction }
  | { kind: "failed"; fileName: string; message: string };

export function AddStatement({ onSent }: { onSent: () => void }) {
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
    <>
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
        <Result
          key={state.fileName}
          doc={state.doc}
          extraction={state.extraction}
          profile={profile}
          onSent={onSent}
        />
      )}
    </>
  );
}

interface ResultProps {
  doc: PDFDocumentProxy;
  extraction: Extraction;
  profile: BankProfile;
  onSent: () => void;
}

function Result({ doc, extraction, profile, onSent }: ResultProps) {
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

      <SendPanel extraction={extraction} profile={profile} onSent={onSent} />
    </main>
  );
}

type Sending =
  | { kind: "ready" }
  | { kind: "sending" }
  | { kind: "sent"; result: UploadResult }
  | { kind: "failed"; message: string };

function SendPanel({ extraction, profile, onSent }: Omit<ResultProps, "doc">) {
  const [cardLabel, setCardLabel] = useState(`${profile.name} card`);
  const [sending, setSending] = useState<Sending>({ kind: "ready" });

  let upload: Upload | undefined;
  let problem: string | null = null;
  try {
    upload = buildUpload(extraction, profile, cardLabel);
  } catch {
    problem = "Use a card name without long numbers. Never enter your card number.";
  }

  async function send() {
    if (!upload) return;
    setSending({ kind: "sending" });
    try {
      setSending({ kind: "sent", result: await api.sendStatement(upload) });
    } catch {
      setSending({
        kind: "failed",
        message: "Couldn't reach the BlindSieve server, so nothing was saved. Try again.",
      });
    }
  }

  return (
    <section className="send" aria-label="Data to send">
      <h2>{extraction.rows.length} transactions to send</h2>
      <TotalsCheck checks={extraction.checks} currency={profile.currency} />
      <RowsTable rows={extraction.rows} />

      <label className="field">
        Card name
        <input
          value={cardLabel}
          maxLength={60}
          disabled={sending.kind !== "ready" && sending.kind !== "failed"}
          onChange={(event) => setCardLabel(event.target.value)}
        />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      <details>
        <summary>Show the exact data</summary>
        <pre>{upload ? JSON.stringify(upload, null, 2) : "Nothing can be sent yet."}</pre>
      </details>

      {sending.kind === "sent" ? (
        <div className="check ok" role="status">
          <p>
            Saved {sending.result.inserted} transactions
            {sending.result.duplicates > 0 &&
              `. ${sending.result.duplicates} were already saved from an earlier upload`}
            .
          </p>
          <button type="button" className="link" onClick={onSent}>
            See your spending
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="button"
            disabled={!upload || sending.kind === "sending"}
            onClick={() => void send()}
          >
            {sending.kind === "sending" ? "Sending…" : "Send to BlindSieve"}
          </button>
          <p className="note">Only the data above is sent. Nothing has left this device yet.</p>
          {sending.kind === "failed" && (
            <p className="problem" role="alert">
              {sending.message}
            </p>
          )}
        </>
      )}
    </section>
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
