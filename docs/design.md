# BlindSieve system design

Status: draft, v0. Last updated 2026-12-13.

## 1. Requirements

**Functional**

- The user opens a credit card statement PDF in the browser, including password-protected ones.
- The browser finds the transactions and removes identity details locally.
- The user sees a redacted preview and the exact data that will be sent, before anything is sent.
- On confirmation, the backend stores the transactions for that user.
- The backend categorises transactions; the user can correct a category.
- The user sees spending by category per month, and trends across months.

**Non-functional**

- Privacy first: the PDF, its full text, the cardholder's name, address, card number and
  statement password never leave the device.
- Re-uploading the same statement does not create duplicates.
- Small scale: one user at first. Even 1,000 users × 12 statements × 200 rows is about 2.4M
  rows a year, which one Postgres database handles easily. No queues, caches or sharding needed.

**Constraints**

- Solo builder: favour few moving parts and one language (TypeScript) end to end.
- v0 supports one bank's statement layout. Until a real bank is chosen, the app reads a made-up
  "Example Bank" layout, generated in tests.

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

## 3. High-level design

```
 Browser (all statement processing happens here)
 ┌──────────────────────────────────────────────────────────────────────┐
 │ File picker ─▶ pdf.js (parses in its own Web Worker; password stays  │
 │                local) ─▶ positioned text items                       │
 │             ─▶ group into lines ─▶ bank profile keeps row lines only │
 │             ─▶ sanitiser cleans descriptions (transfer names, card   │
 │                numbers, long digit runs)                             │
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
- No third-party scripts: no analytics or error-tracking SDKs, and fonts are bundled.
- The app works offline after first load, so a user can switch off their network, process a
  statement, and see it work. (Not built yet.)
- The client code is open for anyone to inspect.

## 4. Deep dive

### Client code (apps/web)

| Module | Job |
| --- | --- |
| `src/pdf/openPdf.ts` | Opens the PDF with pdf.js, asks for a password if needed. Browser only. |
| `src/pdf/readTextItems.ts` | Text and positions from every page. Runs in the browser and in Node tests. |
| `src/extract/extract.ts` | Groups text into lines and keeps only those the bank profile accepts. |
| `src/extract/exampleBank.ts` | The bank profile: one regular expression for a row, plus date and amount parsing. |
| `src/extract/sanitise.ts` | Cleans each kept description. |
| `src/ui/PagePreview.tsx` | Draws the covered page. The visible canvas only ever holds the row areas. |

Adding a bank means adding a profile and a synthetic statement for its tests.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/statements` | Upload rows for one statement. Idempotent. |
| GET | `/api/transactions?month=YYYY-MM` | List transactions. |
| PATCH | `/api/transactions/:id` | Change category (marks it as user-set). |
| GET | `/api/analytics/monthly?from=&to=` | Totals by category per month. |
| GET | `/api/analytics/trends?category=` | One category across months. |
| DELETE | `/api/account` | Delete the user and all their data. |

The row schema lives in one zod package shared by the app and the API. Both sides reject any
field it does not define, so a client bug can't quietly send extra data.

### Data model (Postgres)

```
users         id, auth_subject, created_at
statements    id, user_id, issuer, card_label, period_start, period_end, uploaded_at
              unique (user_id, issuer, card_label, period_end)
transactions  id, user_id, statement_id, posted_on, description, amount_minor, currency,
              category_id, category_source ('rule' | 'user'), fingerprint
              unique (user_id, fingerprint)
categories    id, name
rules         id, user_id (null = global), pattern, category_id, priority
```

- `card_label` is a name the user chooses ("Travel card"), never the card number.
- Amounts are integers in minor units (cents); refunds and payments are negative.
- `fingerprint` = hash of (date, description, amount, currency, position within that day).
  The position keeps two identical coffees on one day as two rows.

### Categorisation

Rules match patterns in the description to a category. User rules come before global ones. When
the user changes a category, offer to save it as a rule. Categorisation runs on the server, so a
better rule can re-categorise past transactions, but it never overwrites a `user` category.

Not in v0: sending descriptions to an LLM. If added later, it gets only cleaned descriptions.

### Analytics

Monthly totals are a `GROUP BY` over `transactions`. At this scale, query on demand and don't
store pre-computed totals.

## 5. Privacy on the server

A transaction history tied to an account is still personal data, so we never describe it as
anonymous.

- Never log request or response bodies. Cloud Run logs every request URL, so never put
  descriptions or amounts in URLs or query strings.
- Encrypt data at rest (Neon does this by default) and connect over TLS only.
- `DELETE /api/account` removes everything for that user.
- Real statements are never committed to the repo (`*.pdf` is gitignored). Test statements are
  generated from code.

## 6. Stack

| Layer | Choice |
| --- | --- |
| Frontend | TypeScript, Vite, React, `pdfjs-dist`. Self-hosted IBM Plex Sans. |
| Frontend hosting | Cloudflare Pages, with CSP in `_headers` |
| API routing | Cloudflare Worker on `/api/*` forwarding to Cloud Run |
| Backend | Node and TypeScript (Hono or Fastify) in one container on Cloud Run |
| Shared schema | zod, in `packages/shared` (added with the API) |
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

Repo layout: pnpm workspace with `apps/web` now, and `apps/api`, `apps/edge` (the Worker) and
`packages/shared` as they are built.

## 7. Build order

Everything runs locally before any hosting is set up.

1. **Browser only (done).** Parse, preview, review table. Nothing is sent.
2. **Local API and Postgres.** API in Node, Postgres in Docker Compose, Vite proxies `/api`.
   Upload, dedupe, categorise, monthly charts.
3. **Production image locally.** Run the API's Docker image against local Postgres.
4. **Hosting.** Cloudflare Pages and Worker, Cloud Run, the database, CI. Only these need the
   cloud to test: the Neon connection from Cloud Run, IAM, deploys, Worker to Cloud Run
   forwarding, Cloudflare Access, domain, cold starts (Cloud Run and Neon both start from idle).

## 8. Open questions

1. Which real bank first?
2. Store the raw description as well as the cleaned one? (Leaning no.)
3. Multi-currency: convert to a home currency for trends, or report per currency?

## 9. Revisit as it grows

- More banks: each is a profile plus a synthetic statement, added on its own.
- Statement dates without a year (common on real statements) need the statement period to
  work out the year.
- A second user: real sign-in, and `user_id` checks on every query.
- Users in the EU: data residency for the database.
- LLM categorisation for descriptions the rules don't recognise.
- Budgets and alerts built on the same monthly totals.
