// Renders small page previews with pdf.js. Loaded on demand from PDF tools only.
import type { PDFDocumentProxy } from 'pdfjs-dist';

export async function openPdf(file: File) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // pdf.js transfers this buffer to its worker, so it gets its own copy. Wasm decoders stay off under the CSP.
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false });
}

export async function thumbnail(doc: PDFDocumentProxy, pageNumber: number, size = 150) {
  const page = await doc.getPage(pageNumber);
  try {
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: size / Math.max(base.width, base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    canvas.width = 0;
    if (!blob) throw Error('Thumbnail failed');
    return URL.createObjectURL(blob);
  } finally { page.cleanup() }
}
