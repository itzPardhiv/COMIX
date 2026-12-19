import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageIndex: number; // 0-based
  targetWidth?: number;
  targetHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  zoom?: number;
  className?: string;
  onPageMeasured?: (pageIndex: number, width: number, height: number) => void;
}

export function PdfPageCanvas({
  pdfDoc,
  pageIndex,
  maxWidth,
  maxHeight,
  zoom = 1,
  className = '',
  onPageMeasured,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      setError(null);
      try {
        const pageNumber = pageIndex + 1;
        if (pageNumber < 1 || pageNumber > pdfDoc.numPages) {
          return;
        }
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        onPageMeasured?.(pageIndex, baseViewport.width, baseViewport.height);

        // Determine CSS fitted scale within maxWidth/maxHeight, then multiply by zoom
        let fitScale = 1;
        if (maxWidth && maxHeight) {
          fitScale = Math.min(maxWidth / baseViewport.width, maxHeight / baseViewport.height);
        } else if (maxWidth) {
          fitScale = maxWidth / baseViewport.width;
        } else if (maxHeight) {
          fitScale = maxHeight / baseViewport.height;
        }

        const cssScale = Math.max(0.1, fitScale * zoom);
        const cssWidth = Math.max(1, Math.round(baseViewport.width * cssScale));
        const cssHeight = Math.max(1, Math.round(baseViewport.height * cssScale));
        setDimensions({ w: cssWidth, h: cssHeight });

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        canvas.width = Math.max(1, Math.floor(renderViewport.width));
        canvas.height = Math.max(1, Math.floor(renderViewport.height));

        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        renderTask = page.render({
          canvas,
          viewport: renderViewport,
        });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          setError(err instanceof Error ? err.message : 'Failed to render PDF page');
        }
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel errors
      }
    };
  }, [pdfDoc, pageIndex, maxWidth, maxHeight, zoom, onPageMeasured]);

  if (error) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-red-500/20 bg-zinc-950/90 px-6 py-10 text-xs text-red-300">
        {error}
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      data-comix-pdf-page="true"
      style={
        dimensions
          ? { width: `${dimensions.w}px`, height: `${dimensions.h}px` }
          : undefined
      }
      className={`block bg-white shadow-[0_20px_70px_rgba(0,0,0,0.85)] ${className}`}
    />
  );
}
