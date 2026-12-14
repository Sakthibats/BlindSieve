import type { Upload, UploadResult } from "@blindsieve/shared";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { citiSingapore } from "../extract/citi";
import { exampleBank } from "../extract/exampleBank";
import { hsbcSingapore } from "../extract/hsbc";
import type { BankProfile, Check, Extraction } from "../extract/types";
import { browserRecognise } from "../ocr/browserOcr";
import { openPdf, PasswordNeeded } from "../pdf/openPdf";
import { buildUpload } from "../payload";
import { readStatement } from "../readStatement";
import { CheckIcon, CloseIcon, FileIcon, LockIcon, Sieve } from "./art";
import { PagePreview } from "./PagePreview";
import { formatMinor, RowsTable } from "./RowsTable";

const PROFILES: BankProfile[] = [hsbcSingapore, citiSingapore, exampleBank];

type State =
  | { kind: "empty" }
  | { kind: "reading"; fileName: string }
  | { kind: "password"; fileName: string; bytes: Uint8Array; incorrect: boolean }
  | { kind: "read"; fileName: string; doc: PDFDocumentProxy; extraction: Extraction }
  | { kind: "failed"; fileName: string; message: string }
  | { kind: "sent"; result: UploadResult };

const STEPS = ["Choose", "Check", "Send"];

function stepOf(state: State): number {
  if (state.kind === "read") return 1;
  if (state.kind === "sent") return 3;
  return 0;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

interface Props {
  onSent: () => void;
  onClose: () => void;
}

export function AddStatement({ onSent, onClose }: Props) {
  const [state, setState] = useState<State>({ kind: "empty" });
  const [profile, setProfile] = useState<BankProfile>(PROFILES[0]);
  const [over, setOver] = useState(false);
  const busy = state.kind === "reading";
  const step = stepOf(state);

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
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setState({ kind: "failed", fileName: file.name, message: "Choose a PDF statement." });
      return;
    }
    await read(file.name, new Uint8Array(await file.arrayBuffer()));
  }

  function onPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "password") return;
    const password = new FormData(event.currentTarget).get("password");
    void read(state.fileName, state.bytes, typeof password === "string" ? password : "");
  }

  function startOver() {
    reset();
    setState({ kind: "empty" });
  }

  return (
    <div className="sheet">
      <header className="sheet-head">
        <div>
          <h2 id="add-title">Add a statement</h2>
          <ol className="steps">
            {STEPS.map((label, i) => (
              <li
                key={label}
                className={i < step ? "done" : undefined}
                aria-current={i === step ? "step" : undefined}
              >
                <span>{i < step ? <CheckIcon size={13} /> : i + 1}</span>
                {label}
              </li>
            ))}
          </ol>
        </div>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>

      {state.kind === "sent" ? (
        <Sent result={state.result} onClose={onClose} />
      ) : state.kind === "read" ? (
        <>
          <div className="filebar">
            <span className="file-chip">
              <FileIcon size={16} />
              {state.fileName}
            </span>
            <span className="note">Read as {profile.name}</span>
            <button type="button" className="text-button" onClick={startOver}>
              Choose another statement
            </button>
          </div>
          <Result
            key={state.fileName}
            doc={state.doc}
            extraction={state.extraction}
            profile={profile}
            onSent={(result) => {
              void state.doc.loadingTask.destroy();
              setState({ kind: "sent", result });
              onSent();
            }}
          />
        </>
      ) : (
        <div className="choose">
          <fieldset className="banks" disabled={busy}>
            <legend>Your bank</legend>
            {PROFILES.map((p) => (
              <label key={p.id} className="bank-option">
                <input
                  type="radio"
                  name="bank"
                  value={p.id}
                  checked={profile.id === p.id}
                  onChange={() => onBank(p.id)}
                />
                <span className="monogram" aria-hidden="true">
                  {initials(p.name)}
                </span>
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.source.kind === "ocr" ? "Read as an image" : "Read from its text"}
                  </small>
                </span>
                <span className="radio-mark" aria-hidden="true">
                  <CheckIcon size={13} />
                </span>
              </label>
            ))}
          </fieldset>

          <div
            className={over ? "drop over" : "drop"}
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setOver(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              if (!busy) void onFile(event.dataTransfer.files[0]);
            }}
          >
            <Sieve busy={busy} size={190} />

            {state.kind === "reading" ? (
              <div className="drop-copy" role="status">
                <p className="drop-title">Reading {state.fileName}</p>
                <p className="note">
                  {profile.source.kind === "ocr"
                    ? "Sifting out the transactions in this browser. This takes a few seconds."
                    : "Sifting out the transactions in this browser."}
                </p>
              </div>
            ) : state.kind === "password" ? (
              <form className="password" onSubmit={onPassword}>
                <label htmlFor="password">
                  {state.incorrect
                    ? "That password didn't open the file. Try again."
                    : `${state.fileName} is password-protected. The password is used only in this browser.`}
                </label>
                <div className="password-row">
                  <input
                    id="password"
                    name="password"
                    type="password"
                    className="input"
                    autoComplete="off"
                    autoFocus
                  />
                  <button type="submit" className="pill-button">
                    Open
                  </button>
                </div>
              </form>
            ) : (
              <div className="drop-copy">
                <p className="drop-title">Drop your statement PDF here</p>
                <label className="pill-button">
                  Choose a PDF
                  <span className="pill-icon">
                    <FileIcon size={15} />
                  </span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(event) => {
                      void onFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                {state.kind === "failed" && (
                  <p role="alert" className="status bad">
                    {state.message}
                  </p>
                )}
              </div>
            )}
          </div>

          <p className="promise">
            <LockIcon size={16} />
            Your statement is read here and never uploaded. You check every row before anything
            is sent.
          </p>
        </div>
      )}
    </div>
  );
}

interface ResultProps {
  doc: PDFDocumentProxy;
  extraction: Extraction;
  profile: BankProfile;
  onSent: (result: UploadResult) => void;
}

function Result({ doc, extraction, profile, onSent }: ResultProps) {
  const pages = Array.from({ length: doc.numPages }, (_, index) => index + 1);

  if (extraction.rows.length === 0) {
    return (
      <p role="alert" className="status bad">
        No transactions found. Check that this is a {profile.name} statement, or choose another
        bank. Nothing has been sent.
      </p>
    );
  }

  return (
    <div className="result">
      <section className="preview" aria-labelledby="preview-title">
        <h3 id="preview-title">What we keep from your statement</h3>
        <p className="note">
          Only the marked rows are sent. Everything under the dots stays on this device.
        </p>
        {pages.map((pageNumber) => (
          <PagePreview key={pageNumber} doc={doc} pageNumber={pageNumber} kept={extraction.kept} />
        ))}
      </section>

      <SendPanel extraction={extraction} profile={profile} onSent={onSent} />
    </div>
  );
}

type Sending = { kind: "ready" } | { kind: "sending" } | { kind: "failed"; message: string };

function SendPanel({ extraction, profile, onSent }: Omit<ResultProps, "doc">) {
  const [cardLabel, setCardLabel] = useState(`${profile.name} card`);
  const [sending, setSending] = useState<Sending>({ kind: "ready" });
  const count = extraction.rows.length;
  const noun = count === 1 ? "transaction" : "transactions";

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
      onSent(await api.sendStatement(upload));
    } catch (error) {
      setSending({
        kind: "failed",
        message:
          error instanceof ApiError && error.status === 409
            ? "This statement is already saved. To add it again, delete it first: select Me at the top, then Statements."
            : "Couldn't reach the BlindSieve server, so nothing was saved. Try again.",
      });
    }
  }

  return (
    <section className="send" aria-labelledby="send-title">
      <h3 id="send-title">
        {count} {noun} ready to send
      </h3>
      <TotalsCheck checks={extraction.checks} currency={profile.currency} />
      <RowsTable rows={extraction.rows} />

      <label className="field">
        Card name
        <input
          className="input"
          value={cardLabel}
          maxLength={60}
          disabled={sending.kind === "sending"}
          onChange={(event) => setCardLabel(event.target.value)}
        />
      </label>
      {problem && (
        <p className="status bad" role="alert">
          {problem}
        </p>
      )}

      <details>
        <summary>Show the exact data</summary>
        <pre>{upload ? JSON.stringify(upload, null, 2) : "Nothing can be sent yet."}</pre>
      </details>

      <button
        type="button"
        className="pill-button wide"
        disabled={!upload || sending.kind === "sending"}
        onClick={() => void send()}
      >
        {sending.kind === "sending" ? "Sending…" : `Send ${count} ${noun}`}
      </button>
      <p className="note center">Only the data above is sent. Nothing has left this device yet.</p>
      {sending.kind === "failed" && (
        <p className="status bad" role="alert">
          {sending.message}
        </p>
      )}
    </section>
  );
}

function Sent({ result, onClose }: { result: UploadResult; onClose: () => void }) {
  return (
    <div className="sent" role="status">
      <span className="sent-badge" aria-hidden="true">
        <CheckIcon size={40} />
      </span>
      <p className="drop-title">
        Saved {result.inserted} {result.inserted === 1 ? "transaction" : "transactions"}
      </p>
      <p className="note">Your statement itself never left this device.</p>
      <button type="button" className="pill-button" onClick={onClose}>
        See your spending
      </button>
    </div>
  );
}

function TotalsCheck({ checks, currency }: { checks: Check[] | null; currency: string }) {
  if (!checks) {
    return (
      <p className="status bad" role="status">
        This statement's totals couldn't be found, so these rows haven't been checked. Compare them
        with your statement before sending.
      </p>
    );
  }
  const failed = checks.filter((check) => !check.ok);
  if (failed.length === 0) {
    return (
      <p className="status good" role="status">
        <CheckIcon size={16} /> These rows add up to the statement's own totals.
      </p>
    );
  }
  return (
    <div className="status bad" role="alert">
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
