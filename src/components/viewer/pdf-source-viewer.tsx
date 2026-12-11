"use client";

import * as React from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCw, FileWarning } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/layout/error-state";
import { findBestQuoteMatch, parseRegionToOverlayBox } from "@/lib/verification";
import type { ActiveSourceReference } from "@/components/viewer/types";

interface PdfHighlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PdfTextRunLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

export function PdfSourceViewer({
  documentId,
  filename,
  activeReference,
  fileUrlOverride,
}: {
  documentId: string;
  filename: string;
  activeReference: ActiveSourceReference | null;
  fileUrlOverride?: string;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const firstHighlightRef = React.useRef<HTMLDivElement | null>(null);
  const renderTaskRef = React.useRef<RenderTask | null>(null);
  const pdfDocRef = React.useRef<PDFDocumentProxy | null>(null);

  const [numPages, setNumPages] = React.useState<number>(0);
  const [pageNumber, setPageNumber] = React.useState<number>(1);
  const [lastSyncedRef, setLastSyncedRef] = React.useState<ActiveSourceReference | null>(null);
  const [zoom, setZoom] = React.useState<number>(1.15);
  const [loadingDoc, setLoadingDoc] = React.useState<boolean>(true);
  const [renderingPage, setRenderingPage] = React.useState<boolean>(false);
  const [highlightRects, setHighlightRects] = React.useState<PdfHighlightRect[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState<number>(0);

  if (activeReference !== lastSyncedRef) {
    setLastSyncedRef(activeReference);
    const target = activeReference?.pageNumber;
    if (target && numPages > 0) {
      setPageNumber(Math.min(Math.max(target, 1), numPages));
    }
  }

  // Load PDF binary via server-side file endpoint
  React.useEffect(() => {
    let cancelled = false;
    let destroyTask: (() => Promise<void>) | null = null;

    async function loadPdf() {
      setLoadingDoc(true);
      setError(null);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjs.getDocument({
          url: fileUrlOverride || `/api/documents/${documentId}/file`,
        });
        destroyTask = () => loadingTask.destroy();

        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setPageNumber((prev) => Math.min(Math.max(prev, 1), doc.numPages));
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load the original PDF document for preview."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingDoc(false);
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      pdfDocRef.current = null;
      if (destroyTask) {
        void destroyTask().catch(() => {});
      }
    };
  }, [documentId, fileUrlOverride, reloadNonce]);

  // Render active page + compute text-layer highlight rects for active citation quote
  React.useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || loadingDoc || numPages === 0) return;

    let cancelled = false;

    async function renderPageAndHighlights() {
      if (!doc || !canvas) return;
      renderTaskRef.current?.cancel();
      setRenderingPage(true);

      try {
        const pdfjs = await import("pdfjs-dist");
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoom });
        const outputViewport = page.getViewport({ scale: zoom * dpr });

        canvas.width = Math.max(1, Math.floor(outputViewport.width));
        canvas.height = Math.max(1, Math.floor(outputViewport.height));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const task = page.render({
          canvasContext: ctx,
          viewport: outputViewport,
          canvas,
        });
        renderTaskRef.current = task;
        await task.promise;

        if (cancelled) return;

        // Compute exact highlight rectangles on the page for the active quote
        const isTargetPage =
          activeReference &&
          (!activeReference.pageNumber || activeReference.pageNumber === pageNumber);

        if (isTargetPage && activeReference.quote) {
          const textContent = await page.getTextContent();
          if (cancelled) return;

          const items = textContent.items as PdfTextRunLike[];
          const spans: { start: number; end: number; item: PdfTextRunLike }[] = [];
          let fullText = "";

          for (const item of items) {
            const str = typeof item.str === "string" ? item.str : "";
            if (!str) continue;
            if (fullText.length > 0 && !fullText.endsWith(" ") && !str.startsWith(" ")) {
              fullText += " ";
            }
            const start = fullText.length;
            fullText += str;
            spans.push({ start, end: fullText.length, item });
          }

          const match = findBestQuoteMatch(fullText, activeReference.quote);
          if (match) {
            const rects: PdfHighlightRect[] = [];
            for (const span of spans) {
              if (span.end <= match.start || span.start >= match.end) continue;
              const tr = span.item.transform;
              if (!Array.isArray(tr) || tr.length < 6) continue;

              const tx = pdfjs.Util.transform(viewport.transform, tr);
              const fontHeight = Math.max(Math.hypot(tx[2], tx[3]), 10);
              const width = Math.max((span.item.width ?? 0) * viewport.scale, 14);
              const left = tx[4];
              const top = tx[5] - fontHeight;

              rects.push({
                left: Math.max(0, left - 2),
                top: Math.max(0, top - 2),
                width: width + 4,
                height: fontHeight + 5,
              });
            }
            setHighlightRects(rects);
          } else {
            setHighlightRects([]);
          }
        } else {
          setHighlightRects([]);
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (!cancelled && name !== "RenderingCancelledException") {
          setError("Could not render this PDF page.");
        }
      } finally {
        if (!cancelled) {
          setRenderingPage(false);
        }
      }
    }

    void renderPageAndHighlights();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [pageNumber, zoom, loadingDoc, numPages, activeReference]);

  // Smoothly scroll first highlight into view when highlights appear
  React.useEffect(() => {
    if (highlightRects.length > 0) {
      firstHighlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightRects]);

  const fallbackRegionOverlay =
    activeReference &&
    highlightRects.length === 0 &&
    (!activeReference.pageNumber || activeReference.pageNumber === pageNumber)
      ? parseRegionToOverlayBox(activeReference.region)
      : null;

  if (error) {
    return (
      <div className="p-4">
        <ErrorState
          title="PDF preview unavailable"
          description={error}
          onRetry={() => setReloadNonce((n) => n + 1)}
          retryLabel="Reload PDF"
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* PDF Toolbar */}
      <div className="border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            disabled={loadingDoc || pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            aria-label="Previous PDF page"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>

          <div className="flex items-center gap-1.5 px-1.5 text-xs">
            <label htmlFor="pdf-page-input" className="sr-only">
              Jump to page number
            </label>
            <input
              id="pdf-page-input"
              type="number"
              min={1}
              max={Math.max(numPages, 1)}
              value={pageNumber}
              disabled={loadingDoc || numPages === 0}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next) && next >= 1 && next <= numPages) {
                  setPageNumber(next);
                }
              }}
              className="border-input bg-background text-foreground focus-visible:outline-ring h-7 w-12 rounded border px-1.5 text-center font-mono text-xs focus-visible:outline-2"
            />
            <span className="text-muted-foreground font-mono">/ {numPages || "—"}</span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            disabled={loadingDoc || pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
            aria-label="Next PDF page"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={loadingDoc || zoom <= 0.7}
            onClick={() => setZoom((z) => Math.max(0.7, Math.round((z - 0.15) * 100) / 100))}
            aria-label="Zoom out"
          >
            <ZoomOut className="size-4" aria-hidden="true" />
          </Button>
          <span className="text-muted-foreground min-w-11 text-center font-mono text-xs">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={loadingDoc || zoom >= 2.2}
            onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))}
            aria-label="Zoom in"
          >
            <ZoomIn className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => setZoom(1.15)}
            aria-label="Reset zoom"
            title="Reset zoom"
          >
            <RotateCw className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="bg-muted/55 relative flex-1 overflow-auto p-4">
        {loadingDoc ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-6">
            <Skeleton className="aspect-[8.5/11] w-full rounded-lg" />
            <p className="text-muted-foreground text-xs">Loading {filename}…</p>
          </div>
        ) : numPages === 0 ? (
          <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 py-16 text-sm">
            <FileWarning className="size-6" aria-hidden="true" />
            <p>No pages could be rendered from this PDF.</p>
          </div>
        ) : (
          <div className="mx-auto flex w-fit flex-col items-center">
            <div className="border-border relative overflow-hidden rounded-lg border bg-white shadow-sm">
              <canvas
                ref={canvasRef}
                aria-label={`Page ${pageNumber} of ${filename}`}
                className="block"
              />

              {/* Exact PDF Text-Layer Highlights */}
              {highlightRects.length > 0 && (
                <div
                  aria-label="Highlighted source text on page"
                  className="pointer-events-none absolute inset-0"
                >
                  {highlightRects.map((rect, idx) => (
                    <div
                      key={idx}
                      ref={idx === 0 ? firstHighlightRef : undefined}
                      className="absolute rounded-[3px] bg-yellow-300/45 ring-1 ring-amber-500/70 transition-opacity"
                      style={{
                        left: `${rect.left}px`,
                        top: `${rect.top}px`,
                        width: `${rect.width}px`,
                        height: `${rect.height}px`,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Scanned-PDF Regional Fallback Overlay */}
              {fallbackRegionOverlay && (
                <div
                  aria-label={`Highlighted region: ${fallbackRegionOverlay.label}`}
                  className="pointer-events-none absolute inset-0"
                >
                  <div
                    className="absolute rounded-lg border-2 border-amber-500 bg-yellow-300/20 shadow-sm transition-all"
                    style={{
                      top: `${fallbackRegionOverlay.topPct}%`,
                      left: `${fallbackRegionOverlay.leftPct}%`,
                      width: `${fallbackRegionOverlay.widthPct}%`,
                      height: `${fallbackRegionOverlay.heightPct}%`,
                    }}
                  >
                    <span className="absolute -top-6 left-0 rounded bg-amber-600 px-2 py-0.5 font-mono text-[10px] font-medium text-white shadow-xs">
                      {fallbackRegionOverlay.label}
                    </span>
                  </div>
                </div>
              )}

              {renderingPage && (
                <div
                  aria-hidden="true"
                  className="bg-background/20 absolute inset-0 backdrop-blur-[1px]"
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
