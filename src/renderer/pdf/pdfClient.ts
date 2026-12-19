import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfDocumentHandle = pdfjsLib.PDFDocumentProxy;

export interface LoadedPdfDocument {
  doc: PdfDocumentHandle;
  destroy: () => Promise<void>;
}

// Bundled with the app (see scripts/copy-pdfjs-assets.mjs): image decoders, character maps
// and standard fonts are always loaded locally, never from the network.
function localAsset(dir: string): string {
  return new URL(`./pdfjs/${dir}/`, document.baseURI).href;
}

export async function loadPdfDocument(url: string): Promise<LoadedPdfDocument> {
  const loadingTask = pdfjsLib.getDocument({
    url,
    useSystemFonts: true,
    cMapUrl: localAsset('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: localAsset('standard_fonts'),
    wasmUrl: localAsset('wasm'),
    iccUrl: localAsset('iccs'),
    // Ignore interactive XFA forms; COMIX only displays pages.
    enableXfa: false,
    // Render what can be rendered from slightly damaged files instead of failing outright.
    stopAtErrors: false,
  });
  const doc = await loadingTask.promise;
  return {
    doc,
    destroy: async () => {
      try {
        await doc.cleanup(false);
      } catch {
        // ignore
      }
      await loadingTask.destroy();
    },
  };
}
