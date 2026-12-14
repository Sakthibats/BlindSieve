# BlindSieve

Credit card statement analytics that keeps your identity details on your device.

Credit card statements tell you what you spent, but not where the money goes by category or how
that changes from month to month. Most analytics tools want the whole statement, including your
name, address and card number. BlindSieve reads the statement in your browser and sends only
the transaction rows: date, cleaned description, amount and currency. Your name, address, card
number and statement password never leave your device, and BlindSieve does not save or keep them.

## Status

Steps 1 and 2 of 4 work locally:

- The browser reads HSBC Singapore credit card statements, using on-device OCR because they have
  no text layer. It checks the rows against the statement's own totals, shows a covered preview
  with only the transaction rows visible, and lists the exact data before you send it.
- The API stores the rows in Postgres without duplicates, sorts them into categories you can
  correct, and shows spending by category for each month.
- Your account (the "Me" chip) shows what is saved and lists your statements, so you can review
  the rows kept from each one or delete it with its transactions.

Hosting is not set up yet. See [docs/design.md](docs/design.md) for the design and build order.

## Run it locally

Needs Node 22 or later and Docker.

```sh
corepack enable pnpm
pnpm install
pnpm db:up                    # Postgres in Docker
pnpm db:migrate               # tables, categories and built-in rules
pnpm dev                      # app http://localhost:5173, API http://localhost:8787
pnpm --filter web fixture     # makes synthetic statements to try
pnpm test
```

## Claude Code skills

This repo includes two project skills in [`.claude/skills/`](.claude/skills/). Claude Code
loads them automatically when you open the project.

| Skill | What it does | Source |
| --- | --- | --- |
| [`frontend-design`](.claude/skills/frontend-design/SKILL.md) | Guidance for distinctive, deliberate UI design: palette, typography, layout and interface copy. | Anthropic, [`claude-plugins-official`](https://github.com/anthropics/claude-plugins-official) (Apache 2.0) |
| [`karpathy-guidelines`](.claude/skills/karpathy-guidelines/SKILL.md) | Coding guidelines that reduce common LLM mistakes: think before coding, keep it simple, make surgical changes, define verifiable goals. | [forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills) (MIT) |

To call a skill directly, type `/frontend-design` or `/karpathy-guidelines` in Claude Code.
