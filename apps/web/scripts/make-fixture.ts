// Writes the synthetic Example Bank statement to a PDF you can open in the app.
// *.pdf is gitignored, so it is never committed.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSyntheticStatement } from "../test/syntheticStatement";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "../test/fixtures/example-bank.pdf");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, await buildSyntheticStatement());
console.log(`Wrote ${out}`);
