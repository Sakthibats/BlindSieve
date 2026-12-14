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

## How to work

- Follow the `karpathy-guidelines` skill for code changes, and the `frontend-design` skill for UI
  work.
- Bank profiles and the sanitiser are pure functions with tests on synthetic statements.
- Amounts are integers in minor units. Refunds and payments are negative.

## Layout

- `apps/web/src/pdf/`: opening PDFs and reading the text layer (pdf.js)
- `apps/web/src/ocr/`: OCR of page areas for statements with no text layer (Tesseract)
- `apps/web/src/extract/`: line grouping, bank profiles (`hsbc.ts`), totals check, cleaning
- `apps/web/src/ui/`: dashboard (chart, breakdown, transactions) and the add-a-statement dialog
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
- `pnpm --filter web fixture`: writes synthetic statements (`example-bank.pdf`, `hsbc-sg.pdf`)
  to `apps/web/test/fixtures/` to try in the app
