# BlindSieve system design

Status: draft, v0. Last updated 2026-12-14.

## 1. Requirements

**Functional**

- The user opens a credit card statement PDF in the browser, including password-protected ones.
- The browser finds the transactions and removes identity details locally.
- The user sees a redacted preview and the exact data that will be sent, before anything is sent.
- On confirmation, the backend stores the transactions for that user.
- The backend categorises transactions; the user can correct a category.
- The user sees spending by category per month, and trends across months.
- The user can review the rows saved from each statement, and delete a statement, which deletes
  its transactions too.

**Non-functional**

- Privacy first: the PDF, its full text, the cardholder's name, address, card number and
  statement password never leave the device.
- A statement is saved once. Uploading it again is refused until the user deletes it; there is
  no replace or merge.
- Small scale: one user at first. Even 1,000 users × 12 statements × 200 rows is about 2.4M
  rows a year, which one Postgres database handles easily. No queues, caches or sharding needed.

**Constraints**

- Solo builder: favour few moving parts and one language (TypeScript) end to end.
- v0 supports HSBC Singapore credit card statements. A made-up "Example Bank" layout with a
  text layer stays in the tests and the bank picker.

## 2. Key decision: send rows, not a redacted PDF

The backend receives only structured transaction rows. It never receives a PDF, redacted or not.

| Option | Risk | Server work |
| --- | --- | --- |
| Send redacted PDF | High. PDF redaction often leaks: text under black boxes stays in the text layer, plus metadata, annotations, attachments and earlier revisions. | Server must parse PDFs. |
| **Send extracted rows (chosen)** | Low. The payload is a short JSON list the user can read in full. | Server only validates JSON. |

The redacted preview is still shown, but only as proof on screen. It is drawn locally and is not
the thing that gets sent.

**Extraction is an allowlist, not PII hunting.** A bank profile keeps only lines that match the
bank's transaction-row pattern (date, description, amount). Everything else on the page is dropped
by default. That is safer than trying to find and remove every kind of personal detail.

## 3. Reading statements with no text layer

HSBC Singapore statements have no text layer: every letter is drawn as a small image (1,850 of
them on page 1, from 354 distinct images). pdf.js finds no text, so these statements are read by
OCR, still entirely in the browser.

- **Tesseract.js (WebAssembly) runs on the device.** Its worker, core and English model (about
  4 MB together) are bundled with the app and served from our origin, never from a CDN.
- **Only set page areas are OCR'd.** Each OCR profile lists the areas to read: for HSBC, the
  statement period, the transaction table and the account summary. The name, card number and
  mailing address are outside them and never become text.
- **Rows are checked against the statement's own totals.** Purchases must add up to the printed
  "Purchases & Debits", credits to "Payments & Credits", and the previous balance plus purchases
  minus credits to "Total Due". A misread amount fails the check, and the app tells the user to
  compare the rows with the statement before sending.
- **Descriptions are not checked.** OCR can misread a letter in a merchant name. The user sees
  every description in the review table.

Rejected alternative: a lookup table from each letter image to its character. It is exact and
needs no model, but each glyph must be labelled once, a character not seen before can't be read,
and a font or size change breaks it.

Each bank profile says where its text comes from (`text` or `ocr` with areas) and which lines
are rows. HSBC row dates have no year; it comes from the statement period, going back a year
for December rows on a January statement.

## 4. High-level design

```
 Browser (all statement processing happens here)
 ┌──────────────────────────────────────────────────────────────────────┐
 │ File picker ─▶ pdf.js (parses in its own Web Worker; password stays  │
 │                local)                                                │
 │   text layer ─▶ positioned text ─▶ lines                             │
 │   no text    ─▶ render page ─▶ Tesseract OCR of set areas ─▶ lines   │
 │             ─▶ bank profile keeps row lines only, reads totals       │
 │             ─▶ sanitiser cleans descriptions (transfer names, card   │
 │                numbers, long digit runs)                             │
 │             ─▶ rows checked against the statement's totals           │
 │                                                                      │
 │ Preview: page drawn off screen, shown fully covered except kept rows │
 │ Review table and exact JSON: "N transactions to send"  [Send]        │
 └──────────────────────────────────────────┬───────────────────────────┘
                                            │ POST /api/statements (same origin)
                                            ▼
 Cloudflare: Pages serves the app; a Worker on /api/* forwards to Cloud Run
                                            │ + shared secret header
                                            ▼
 Cloud Run (API container) ─▶ validate ─▶ dedupe ─▶ categorise ─▶ Postgres
                                                                    │
 Dashboard ◀── GET /api/analytics/monthly, /trends ◀────────────────┘
```

Why a Worker in front of Cloud Run: the app and the API share one origin, so there is no CORS
setup and the CSP can stay `connect-src 'self'`. Cloud Run's own custom domains are limited, and a
Google load balancer has a fixed monthly cost. Cloud Run rejects requests without the Worker's
shared secret, so its `run.app` URL can't be called directly. Note that Cloudflare sees API
traffic in the clear, as with any proxied Cloudflare setup; it does not store it.

### Making "it never left your device" checkable

We can't make the user trust us, but we can make the claim easy to check:

- Parsing makes no network calls. A strict Content Security Policy (`connect-src 'self'`), set in
  the Pages `_headers` file, stops the page from contacting any other host.
- Nothing is sent until the user presses Send. The review table and the "Show the exact data"
  panel show the complete payload.
- No third-party scripts: no analytics or error-tracking SDKs. Fonts and the OCR engine and
  model are bundled.
- The app works offline after first load, so a user can switch off their network, process a
  statement, and see it work. (Not built yet.)
- The client code is open for anyone to inspect.

## 5. Deep dive

### Client code (apps/web)

| Module | Job |
| --- | --- |
| `src/pdf/openPdf.ts` | Opens the PDF with pdf.js, asks for a password if needed. Browser only. |
| `src/readStatement.ts` | Reads text by the profile's source, then extracts and checks rows. |
| `src/pdf/readTextItems.ts` | Text and positions from the text layer, skipping text that runs off the page. Runs in the browser and in Node tests. |
| `src/ocr/readOcrLines.ts` | Renders pages and OCRs the profile's areas into lines with positions. |
| `src/ocr/browserOcr.ts` | Tesseract in the browser, loaded from `/ocr/` (copied by `scripts/copy-ocr-assets.mjs`). |
| `src/extract/extract.ts` | Groups text-layer items into lines, keeps the profile's rows, checks totals. |
| `src/extract/hsbc.ts` | HSBC Singapore: OCR areas, row pattern tolerant of OCR slips, period, totals. |
| `src/extract/citi.ts` | Citibank Singapore: text layer, rows with credits in brackets, year from the statement date, six-figure summary as totals. |
| `src/extract/exampleBank.ts` | The made-up text-layer bank used in tests. |
| `src/extract/sanitise.ts` | Cleans each kept description. |
| `src/ui/PagePreview.tsx` | Draws the covered page. The visible canvas only ever holds the row areas. |

Adding a bank means adding a profile and a synthetic statement with its layout and made-up
details. Tests run the real pdf.js and, for OCR profiles, real Tesseract in Node.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/categories` | Category ids and names. |
| POST | `/api/statements` | Upload rows for one statement. 409 if it is already saved. |
| GET | `/api/statements` | Saved statements, with each one's transaction count, net total and number of user-set categories. |
| GET | `/api/statements/:id/transactions` | The rows saved from one statement, to review it. |
| DELETE | `/api/statements/:id` | Delete a statement and its transactions. |
| GET | `/api/transactions?month=YYYY-MM` | List transactions. |
| PATCH | `/api/transactions/:id` | Change category (marks it as user-set). |
| GET | `/api/analytics/monthly?from=&to=` | Totals by category per month. |
| GET | `/api/analytics/trends?category=&from=&to=` | One category across months. |
| DELETE | `/api/account` | Delete the user and all their data. |

The row schema lives in one zod package shared by the app and the API. Both sides reject any
field it does not define, so a client bug can't quietly send extra data.

### Data model (Postgres)

```
users         id, auth_subject, created_at
statements    id, user_id, issuer, card_label, period_start, period_end, fingerprint, uploaded_at
              unique (user_id, issuer, card_label, period_end)
              unique (user_id, fingerprint)
transactions  id, user_id, statement_id (on delete cascade), transaction_date, description,
              amount_minor, currency, category_id, category_source ('rule' | 'user')
categories    id, name
rules         id, user_id (null = global), pattern, category_id, priority
```

- `card_label` is a name the user chooses ("Travel card"), never the card number.
- Amounts are integers in minor units (cents); refunds and payments are negative.
- `fingerprint` = hash of the issuer, the period and the statement's rows (sorted), computed by
  the server from the upload. The card name isn't part of it, so renaming the card doesn't let
  the same statement in twice.
- A statement is saved once. There is no replace or merge: to upload it again, the user deletes
  it (its transactions and their user-set categories go with it), and the next upload is new.

### Categorisation

Rules match patterns in the description to a category. User rules come before global ones. When
the user changes a category, offer to save it as a rule. Categorisation runs on the server, so a
better rule can re-categorise past transactions, but it never overwrites a `user` category.

Not in v0: sending descriptions to an LLM. If added later, it gets only cleaned descriptions.

### Analytics

Monthly totals are a `GROUP BY` over `transactions`. At this scale, query on demand and don't
store pre-computed totals.

## 6. Privacy on the server

A transaction history tied to an account is still personal data, so we never describe it as
anonymous.

- Never log request or response bodies. Cloud Run logs every request URL, so never put
  descriptions or amounts in URLs or query strings.
- Encrypt data at rest (Neon does this by default) and connect over TLS only.
- `DELETE /api/statements/:id` removes a statement and every transaction from it, so nothing
  in the app refers to it afterwards. `DELETE /api/account` removes everything for that user.
- Deleted rows stay in the database's history until it expires (Neon's restore window, and
  Postgres until vacuum). Keep that window short when hosting.
- Real statements are never committed to the repo (`*.pdf` is gitignored). Test statements are
  generated from code.

## 7. Stack

| Layer | Choice |
| --- | --- |
| Frontend | TypeScript, Vite, React, `pdfjs-dist`, `tesseract.js`. Self-hosted Bricolage Grotesque and Plus Jakarta Sans. |
| Frontend hosting | Cloudflare Pages, with CSP in `_headers` |
| API routing | Cloudflare Worker on `/api/*` forwarding to Cloud Run |
| Backend | Node and TypeScript (Hono) in one container on Cloud Run |
| Shared schema | zod, in `packages/shared`, used by the app and the API |
| Database | Postgres on Neon (free plan), same region as Cloud Run. Local dev: Postgres in Docker |
| Database access | Drizzle ORM, `drizzle-kit` migrations |
| Access | No sign-in while single-user. Once hosted, Cloudflare Access gates the app and `/api` |
| Secrets | GCP Secret Manager (incl. the Neon connection string); Wrangler secrets for the Worker |
| Images | Artifact Registry |
| CI/CD | GitHub Actions; GCP access through Workload Identity Federation, no JSON keys |
| Tests | Vitest; Playwright for end-to-end once the API exists |

### Why these choices

- **Postgres, not NoSQL.** The data is fixed-shape rows, and the main queries are `GROUP BY`
  month and category. Dedupe is a unique constraint, recategorising is one `UPDATE`, and a fixed
  schema refuses fields the API should never have accepted. A document store would need running
  totals kept on every write.
- **Neon, not Supabase or Cloud SQL.** BlindSieve is used about once a month. Neon's free plan
  scales to zero after 5 minutes idle and wakes on the next connection. Supabase's free plan
  pauses after a week of low activity and needs a manual restore; its API, auth and storage
  overlap with Cloud Run. Cloud SQL costs from about $10 a month. Moving away later is a
  `pg_dump` and a new connection string.
- **No sign-in yet, but never an open API.** With one user, building sign-in can wait. The hosted
  app and `/api` still sit behind Cloudflare Access, so only the owner's account reaches them.
  Revisit (for example Firebase Auth or passkeys) before a second user.

Repo layout: pnpm workspace with `apps/web`, `apps/api` and `packages/shared`; `apps/edge` (the
Worker) comes with hosting.

## 8. Build order

Everything runs locally before any hosting is set up.

1. **Browser only (done).** Parse (text layer or OCR), totals check, preview, review table.
   Nothing is sent.
2. **Local API and Postgres (done).** Hono API, Postgres in Docker Compose, Vite proxies `/api`.
   Upload, dedupe, rule-based categories with user overrides, monthly totals by category,
   an account dialog (overview of what is saved; review or delete each statement). API
   tests run on PGlite (Postgres in WebAssembly), so they need no Docker. The app opens on
   a dashboard (monthly chart by category, breakdown, transactions) and adds statements in a
   dialog.
3. **Production image locally.** Run the API's Docker image against local Postgres.
4. **Hosting.** Cloudflare Pages and Worker, Cloud Run, the database, CI. Only these need the
   cloud to test: the Neon connection from Cloud Run, IAM, deploys, Worker to Cloud Run
   forwarding, Cloudflare Access, domain, cold starts (Cloud Run and Neon both start from idle).

## 9. Open questions

1. Do longer HSBC statements continue the table on page 2, and in what layout? Only a one-page
   statement has been tried. If rows are missed, the totals check fails.
2. Store the raw description as well as the cleaned one? (Leaning no.)
3. Multi-currency: convert to a home currency for trends, or report per currency?

## 10. Revisit as it grows

- More banks: each is a profile plus a synthetic statement, added on its own.
- OCR slips in descriptions could hurt categorisation; rules may need to tolerate them.
- A second user: real sign-in, and `user_id` checks on every query.
- Users in the EU: data residency for the database.
- LLM categorisation for descriptions the rules don't recognise.
- Budgets and alerts built on the same monthly totals.
