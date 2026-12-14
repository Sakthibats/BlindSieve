// Writes the synthetic statements to PDFs you can open in the app.
// *.pdf is gitignored, so they are never committed.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSyntheticCiti } from "../test/syntheticCiti";
import { buildSyntheticHsbc } from "../test/syntheticHsbc";
import { buildSyntheticStatement } from "../test/syntheticStatement";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../test/fixtures");
mkdirSync(dir, { recursive: true });
for (const [name, build] of [
  ["example-bank.pdf", buildSyntheticStatement],
  ["hsbc-sg.pdf", buildSyntheticHsbc],
  ["citi-sg.pdf", buildSyntheticCiti],
] as const) {
  writeFileSync(resolve(dir, name), await build());
  console.log(`Wrote ${resolve(dir, name)}`);
}
