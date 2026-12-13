import { createWorker, PSM, type Worker } from "tesseract.js";
import { linesFromBlocks, type Recognise } from "./readOcrLines";

// Tesseract's worker, WebAssembly core and English model are served from our own origin
// (copied into public/ocr by scripts/copy-ocr-assets.mjs). Nothing is fetched from a CDN, and
// the page images never leave the browser.
function local(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}ocr/${path}`, window.location.href).href;
}

let worker: Promise<Worker> | undefined;

function getWorker(): Promise<Worker> {
  worker ??= createWorker("eng", 1, {
    workerPath: local("worker.min.js"),
    corePath: local("core"),
    langPath: local("lang"),
    workerBlobURL: false,
  }).then(async (w) => {
    await w.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: "1",
    });
    return w;
  });
  return worker;
}

export const browserRecognise: Recognise = async (canvas, rect) => {
  const ocr = await getWorker();
  const { data } = await ocr.recognize(
    canvas as HTMLCanvasElement,
    { rectangle: rect },
    { blocks: true, text: false },
  );
  return linesFromBlocks(data.blocks);
};
