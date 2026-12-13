// Copies Tesseract's worker, WebAssembly core and English model into public/ocr, so the app
// serves them itself and never loads them from a CDN. public/ocr is gitignored.
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const out = resolve(dirname(fileURLToPath(import.meta.url)), "../public/ocr");
const tesseract = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(createRequire(tesseract + "/").resolve("tesseract.js-core/package.json"));
const lang = join(dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "core"), { recursive: true });
cpSync(join(tesseract, "dist/worker.min.js"), join(out, "worker.min.js"));
for (const file of readdirSync(core).filter((f) => /-lstm\.wasm(\.js)?$|-lstm\.js$/.test(f))) {
  cpSync(join(core, file), join(out, "core", file));
}
cpSync(join(lang, "eng.traineddata.gz"), join(out, "lang/eng.traineddata.gz"));
console.log(`OCR assets copied to ${out}`);
