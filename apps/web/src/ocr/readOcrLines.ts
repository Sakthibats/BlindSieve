import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Line, OcrArea } from "../extract/types";

/** Pixels per PDF unit when rendering for OCR (about 290 dpi). */
export const OCR_SCALE = 4;

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface OcrLine {
  text: string;
  /** Pixels on the rendered page, from the top left. */
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

/** Runs OCR on one rectangle of a rendered page. Browser and Node each supply their own. */
export type Recognise = (canvas: unknown, rect: Rect) => Promise<OcrLine[]>;

interface CanvasFactory {
  create(width: number, height: number): { canvas: HTMLCanvasElement };
  destroy(canvasAndContext: { canvas: HTMLCanvasElement }): void;
}

/** Renders the pages the areas are on, OCRs each area, and returns its lines in PDF units. */
export async function readOcrLines(
  doc: PDFDocumentProxy,
  areas: OcrArea[],
  recognise: Recognise,
): Promise<Line[]> {
  const factory = doc.canvasFactory as CanvasFactory;
  const lines: Line[] = [];

  for (const pageNumber of [...new Set(areas.map((area) => area.page))]) {
    if (pageNumber > doc.numPages) continue;
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: OCR_SCALE });
    const target = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: target.canvas, viewport }).promise;

    const pageHeight = viewport.height / OCR_SCALE;
    for (const area of areas.filter((a) => a.page === pageNumber)) {
      const rect = {
        left: area.x * OCR_SCALE,
        top: area.top * OCR_SCALE,
        width: area.width * OCR_SCALE,
        height: area.height * OCR_SCALE,
      };
      for (const ocrLine of await recognise(target.canvas, rect)) {
        const text = ocrLine.text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        const { x0, y0, x1, y1 } = ocrLine.bbox;
        lines.push({
          page: pageNumber,
          text,
          region: {
            page: pageNumber,
            x: x0 / OCR_SCALE - 2,
            y: pageHeight - y1 / OCR_SCALE - 2,
            width: (x1 - x0) / OCR_SCALE + 4,
            height: (y1 - y0) / OCR_SCALE + 4,
          },
        });
      }
    }
    factory.destroy(target);
  }
  return lines;
}

/** Flattens tesseract.js block output into lines. */
export function linesFromBlocks(
  blocks: { paragraphs: { lines: OcrLine[] }[] }[] | null,
): OcrLine[] {
  return (blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.map(({ text, bbox }) => ({ text, bbox })),
    ),
  );
}
