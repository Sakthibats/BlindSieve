import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef } from "react";
import type { Region } from "../extract/types";

// Match --mesh-ground, --mesh-dot and --cobalt in styles.css.
const MESH_GROUND = "#f3f5f9";
const MESH_DOT = "#c9d1de";
const TICK = "#2b4acb";
const MESH_STEP = 15;
const SCALE = 1.5;

/** Covers the whole canvas with the dot mesh that marks what is held back. */
function drawMesh(context: CanvasRenderingContext2D, width: number, height: number) {
  context.fillStyle = MESH_GROUND;
  context.fillRect(0, 0, width, height);
  context.fillStyle = MESH_DOT;
  context.beginPath();
  for (let y = MESH_STEP / 2; y < height; y += MESH_STEP) {
    for (let x = MESH_STEP / 2; x < width; x += MESH_STEP) {
      context.moveTo(x + 1.6, y);
      context.arc(x, y, 1.6, 0, Math.PI * 2);
    }
  }
  context.fill();
}

interface Props {
  doc: PDFDocumentProxy;
  pageNumber: number;
  kept: Region[];
}

/**
 * Draws the page off screen, then shows a fully covered copy with only the kept rows cut out,
 * each marked with a tick. The visible canvas never holds the rest of the page.
 */
export function PagePreview({ doc, pageNumber, kept }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;

    (async () => {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: SCALE });
      const source = document.createElement("canvas");
      source.width = Math.ceil(viewport.width);
      source.height = Math.ceil(viewport.height);
      task = page.render({ canvas: source, viewport });
      await task.promise;

      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (cancelled || !canvas || !context) return;
      canvas.width = source.width;
      canvas.height = source.height;
      drawMesh(context, canvas.width, canvas.height);
      context.fillStyle = TICK;

      for (const region of kept) {
        if (region.page !== pageNumber) continue;
        const [x1, y1] = viewport.convertToViewportPoint(region.x, region.y) as number[];
        const [x2, y2] = viewport.convertToViewportPoint(
          region.x + region.width,
          region.y + region.height,
        ) as number[];
        const x = Math.min(x1, x2);
        const y = Math.min(y1, y2);
        const width = Math.abs(x2 - x1);
        const height = Math.abs(y2 - y1);
        context.drawImage(source, x, y, width, height, x, y, width, height);
        context.fillRect(Math.max(0, x - 9), y, 3, height);
      }
    })().catch((error: unknown) => {
      if (!(error instanceof Error && error.name === "RenderingCancelledException")) throw error;
    });

    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber, kept]);

  return (
    <canvas
      ref={canvasRef}
      className="page"
      aria-label={`Page ${pageNumber}, covered except for transaction rows`}
    />
  );
}
