import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// pdf.js parses the file in its own Web Worker, served from our origin.
GlobalWorkerOptions.workerSrc = workerUrl;

export class PasswordNeeded extends Error {
  constructor(readonly incorrect: boolean) {
    super(incorrect ? "Incorrect password" : "Password needed");
  }
}

/** Opens a PDF in this browser. The bytes and the password never leave it. */
export async function openPdf(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  try {
    // pdf.js takes ownership of the buffer it is given, so pass a copy to allow retries.
    return await getDocument({ data: bytes.slice(), password }).promise;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new PasswordNeeded(password !== undefined);
    }
    throw error;
  }
}
