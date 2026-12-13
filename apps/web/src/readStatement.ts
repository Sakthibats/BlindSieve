import type { PDFDocumentProxy } from "pdfjs-dist";
import { extractRows, groupLines } from "./extract/extract";
import type { BankProfile, Extraction } from "./extract/types";
import { readOcrLines, type Recognise } from "./ocr/readOcrLines";
import { readTextItems } from "./pdf/readTextItems";

/** Reads a statement with the profile's text source, then keeps and checks its rows. */
export async function readStatement(
  doc: PDFDocumentProxy,
  profile: BankProfile,
  recognise: Recognise,
): Promise<Extraction> {
  const lines =
    profile.source.kind === "text"
      ? groupLines(await readTextItems(doc))
      : await readOcrLines(doc, profile.source.areas, recognise);
  return extractRows(lines, profile);
}
