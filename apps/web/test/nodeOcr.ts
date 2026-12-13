import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createWorker, PSM } from "tesseract.js";
import { linesFromBlocks, type Recognise } from "../src/ocr/readOcrLines";

// OCR for tests, in Node. Uses the English model from node_modules, so tests need no network.
const require = createRequire(import.meta.url);
const langPath = join(dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");

export async function createNodeRecognise(): Promise<{ recognise: Recognise; stop: () => Promise<void> }> {
  const worker = await createWorker("eng", 1, { langPath, cacheMethod: "none" });
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: "1",
  });
  const recognise: Recognise = async (canvas, rect) => {
    const png = (canvas as { toBuffer(type: string): Buffer }).toBuffer("image/png");
    const { data } = await worker.recognize(png, { rectangle: rect }, { blocks: true, text: false });
    return linesFromBlocks(data.blocks);
  };
  return { recognise, stop: () => worker.terminate().then(() => undefined) };
}
