# BlindSieve

Credit card statement analytics where the statement is processed in the user's browser. Only
cleaned transaction rows (date, description, amount, currency) are sent to the backend, which
stores them for category analytics and monthly trends.

Design: [docs/design.md](docs/design.md). Read it before changing the parser, the API or the
data model. Stack: Vite + React + pdf.js on Cloudflare Pages, API on Cloud Run, Postgres on
Neon. No sign-in while single-user.

## Privacy rules (non-negotiable)

- Never send the PDF, its full text, or any identity detail (name, address, card number,
  statement password) to the server. The upload payload is rows only.
- Extraction is an allowlist: a bank profile keeps lines that match its row pattern and drops
  the rest. Don't switch to finding and removing PII.
- OCR profiles read only their listed page areas. Keep the name, card number and address
  outside those areas.
- OCR runs in the browser with Tesseract assets served from our origin (`public/ocr/`), never
  a CDN.
- No third-party scripts, fonts or network calls in the app.
- The server rejects unexpected fields. Never log request or response bodies, and never put
  statement data in URLs.
- Real statements live only in `~/BlindSieveData/`, outside the repo. Read one only when the user
  asks, to learn a bank's layout. Never copy a real detail (name, address, card number, real
  merchants or amounts) into the repo: not in test statements, code, comments or commit
  messages. Test statements copy the layout with made-up values and are generated from code
  (`apps/web/test/syntheticStatement.ts`).
- If a change could send more data off the device, stop and ask first.

## Progress

Build order and details are in [docs/design.md](docs/design.md) (section 8).

1. Done: browser only. Parse the text layer or OCR page areas, check rows against the
   statement's totals, show a covered preview and the exact payload. Banks: HSBC Singapore
   (image-only, so OCR), Citibank Singapore (text layer) and a synthetic Example Bank (text layer).
2. Done: local API and Postgres. Upload without duplicates, rule-based categories with user
   overrides, monthly totals by category. Then a UI redesign: the app opens on a dashboard
   (summary of the selected month, privacy card, stacked monthly chart, breakdown,
   transactions) with empty states, and statements are added in a three-step dialog (choose,
   check, send). The account chip opens an account dialog: an overview of what is saved, and
   the statements, each to review (its saved rows) or delete with its transactions. A
   statement is saved once; there is no replace: delete it, then upload it again as new.
   Changing a row's category offers to save a rule (`POST /api/rules`): the user's rules are
   stored in the database, never in the repo, and re-sort past rows that rules categorised,
   leaving hand-picked ones. There is no screen yet to list or delete saved rules.
3. Next: run the API's production Docker image against local Postgres.
4. Then: hosting (Cloudflare Pages and Worker, Cloud Run, Neon, Cloudflare Access, CI).

Known gaps: only one-page HSBC statements and one single-card Citibank statement have been tried; OCR slips in descriptions can land a
row in the wrong category (a misread "GRAB *FOOD" goes to Transport); one currency (SGD).

## Directions taken

- Send rows, not a redacted PDF: the server never needs the document.
- Image-only statements: OCR in the browser plus a totals check, not matching glyph shapes.
- Postgres (relational analytics), on Neon rather than Supabase or Cloud SQL. Not NoSQL.
- No sign-in while there is one user; Cloudflare Access will guard the hosted app.
- Local Postgres runs on port 54329 because 5433 was taken on the dev machine. Ports and
  connection strings get set again when hosting is planned.
- UI: friendly light theme (periwinkle page, white cards, black pill buttons, a sieve mascot,
  gentle motion). Stats come first; adding a statement never leaves the dashboard. Rejected
  along the way: two separate views, and a plainer "paper and mesh" look that felt clinical.
- Chart colours are fixed per category (`apps/web/src/ui/SpendingChart.tsx`) and were checked
  with a colour-blind palette validator. Some fall below 3:1 contrast on white, so values are
  always also shown as text (breakdown list, table view). Re-check if you change them.
- Fonts (Bricolage Grotesque, Plus Jakarta Sans) are npm packages bundled with the app.

## How to work

- Bank profiles and the sanitiser are pure functions with tests on synthetic statements.
- Amounts are integers in minor units. Refunds and payments are negative.
- UI must work at phone width, show visible keyboard focus and respect reduced motion. Check UI
  changes in a browser with synthetic statements only.
- Commit or push only when the user asks. Before committing, search the diff for real details
  from the statement in `~/BlindSieveData/`.

## Layout

- `apps/web/src/pdf/`: opening PDFs and reading the text layer (pdf.js)
- `apps/web/src/ocr/`: OCR of page areas for statements with no text layer (Tesseract)
- `apps/web/src/extract/`: line grouping, bank profiles (`hsbc.ts`, `citi.ts`), totals check, cleaning
- `apps/web/src/ui/`: dashboard (`Dashboard.tsx`, `SpendingChart.tsx`), the add-a-statement
  dialog (`AddStatement.tsx`, `PagePreview.tsx`), the account dialog (`Account.tsx`) with its
  statements list (`Statements.tsx`), icons and mascot (`art.tsx`)
- `apps/web/test/`: Vitest tests and the synthetic statement builders
- `apps/api/src/`: Hono API (`app.ts`), categorisation rules, Drizzle schema and seed (`db/`)
- `apps/api/drizzle/`: generated SQL migrations. Change `db/schema.ts`, then `pnpm --filter api db:generate`
- `packages/shared/`: the upload schema (zod) and API types, used by both sides

## Commands

Run from the repo root (Node 22, pnpm via `corepack enable pnpm`):

- `pnpm install`
- `pnpm db:up`: Postgres in Docker on localhost:54329 (Docker must be running)
- `pnpm db:migrate`: apply migrations and seed categories and built-in rules
- `pnpm dev`: app at http://localhost:5173 and API at http://localhost:8787
- `pnpm test`: API tests use PGlite, so they don't need Docker
- `pnpm typecheck`
- `pnpm build`
- `pnpm --filter web fixture`: writes synthetic statements (`example-bank.pdf`, `hsbc-sg.pdf`, `citi-sg.pdf`)
  to `apps/web/test/fixtures/` to try in the app
