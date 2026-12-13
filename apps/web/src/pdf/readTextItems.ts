import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "../extract/types";

/** Reads every piece of text with its position. Works with the browser and Node builds of pdf.js. */
export async function readTextItems(doc: PDFDocumentProxy): Promise<TextItem[]> {
  const items: TextItem[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const [, , c, d, x, y] = item.transform as number[];
      items.push({
        page: pageNumber,
        text: item.str,
        x,
        y,
        width: item.width,
        height: item.height || Math.hypot(c, d),
      });
    }
  }
  return items;
}
