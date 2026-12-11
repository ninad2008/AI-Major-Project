"use client";

import * as React from "react";
import { Contrast, RotateCw, ZoomIn, ZoomOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseRegionToOverlayBox } from "@/lib/verification";
import type { ActiveSourceReference } from "@/components/viewer/types";

export function ImageSourceViewer({
  documentId,
  filename,
  activeReference,
}: {
  documentId: string;
  filename: string;
  activeReference: ActiveSourceReference | null;
}) {
  const [zoom, setZoom] = React.useState(1);
  const [rotation, setRotation] = React.useState(0);
  const [enhanceScan, setEnhanceScan] = React.useState(false);
  const overlayRef = React.useRef<HTMLDivElement | null>(null);

  const regionBox = React.useMemo(
    () =>
      activeReference
        ? parseRegionToOverlayBox(activeReference.region || activeReference.location)
        : null,
    [activeReference]
  );

  React.useEffect(() => {
    if (regionBox) {
      overlayRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [regionBox]);

  return (
    <div className="flex h-full flex-col">
      {/* Image Toolbar */}
      <div className="border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={zoom <= 0.5}
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
            aria-label="Zoom out image"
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
            disabled={zoom >= 2.5}
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
            aria-label="Zoom in image"
          >
            <ZoomIn className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="Rotate image 90 degrees"
            title="Rotate 90°"
          >
            <RotateCw className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={enhanceScan ? "subtle" : "outline"}
            aria-pressed={enhanceScan}
            onClick={() => setEnhanceScan((prev) => !prev)}
            className="h-7 gap-1.5 px-2.5 text-xs"
          >
            <Contrast className="size-3.5" aria-hidden="true" />
            Enhance Scan
          </Button>
          {(zoom !== 1 || rotation !== 0 || enhanceScan) && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="Reset image view"
              onClick={() => {
                setZoom(1);
                setRotation(0);
                setEnhanceScan(false);
              }}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Image Canvas with Spatial Region Highlight Overlay */}
      <div className="bg-muted/55 flex flex-1 items-center justify-center overflow-auto p-6">
        <div
          className="relative inline-block transition-transform duration-200"
          style={{
            transform: `scale(${zoom}) rotate(${rotation}deg)`,
            transformOrigin: "center center",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/documents/${documentId}/file`}
            alt={`Original uploaded source image: ${filename}`}
            className={cn(
              "border-border bg-card block max-w-full rounded-lg border shadow-sm transition-all duration-200",
              enhanceScan && "brightness-105 contrast-125 saturate-75"
            )}
          />

          {regionBox && (
            <div
              ref={overlayRef}
              aria-label={`Highlighted source region: ${regionBox.label}`}
              className="pointer-events-none absolute rounded-lg border-2 border-amber-500 bg-yellow-300/25 shadow-md ring-2 ring-amber-400/30 transition-all"
              style={{
                top: `${regionBox.topPct}%`,
                left: `${regionBox.leftPct}%`,
                width: `${regionBox.widthPct}%`,
                height: `${regionBox.heightPct}%`,
              }}
            >
              <span className="absolute -top-6 left-0 max-w-full truncate rounded bg-amber-600 px-2 py-0.5 font-mono text-[10px] font-medium text-white shadow-xs">
                {regionBox.label}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
