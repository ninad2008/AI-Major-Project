"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ExternalLink, Quote, ScanEye, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ImageSourceViewer } from "@/components/viewer/image-source-viewer";
import { SlideDeckViewer } from "@/components/viewer/slide-deck-viewer";
import { DocxSourceViewer } from "@/components/viewer/docx-source-viewer";

const PdfSourceViewer = dynamic(
  () => import("@/components/viewer/pdf-source-viewer").then((m) => m.PdfSourceViewer),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 p-4">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-[480px] w-full rounded-lg" />
      </div>
    ),
  }
);
import type {
  ActiveSourceReference,
  SourceUnitView,
  ViewerDocumentInfo,
} from "@/components/viewer/types";

export function SourceViewer({
  document,
  units,
  activeReference,
  onClearReference,
}: {
  document: ViewerDocumentInfo;
  units: SourceUnitView[];
  activeReference: ActiveSourceReference | null;
  onClearReference: () => void;
}) {
  return (
    <div className="border-border bg-card flex h-full min-h-[540px] flex-col overflow-hidden rounded-2xl border shadow-xs">
      {/* Top Source Chrome */}
      <div className="border-border bg-card flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
            {document.type}
          </Badge>
          <span className="text-muted-foreground truncate font-mono text-xs">
            {document.originalFilename}
          </span>
          {document.requiresVisionOcr && (
            <Badge variant="warning" className="hidden sm:inline-flex">
              <ScanEye aria-hidden="true" />
              Vision / OCR
            </Badge>
          )}
        </div>

        <Button asChild size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs">
          <Link
            href={`/api/documents/${document.id}/file`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            Original
          </Link>
        </Button>
      </div>

      {/* Active Citation Spotlight Banner */}
      {activeReference && (
        <div
          role="status"
          aria-live="polite"
          className="border-warning/30 bg-highlight/45 text-foreground flex items-start justify-between gap-3 border-b px-4 py-2.5 text-xs"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Quote className="text-primary size-3.5 shrink-0" aria-hidden="true" />
              <span className="font-semibold">Verifying Source Reference:</span>
              <Badge variant="citation">{activeReference.location}</Badge>
              {activeReference.region && activeReference.region !== "not found" && (
                <span className="text-muted-foreground">· {activeReference.region}</span>
              )}
            </div>
            {activeReference.quote && activeReference.quote !== "not found" && (
              <p className="text-foreground/90 font-serif text-xs leading-relaxed">
                &ldquo;{activeReference.quote}&rdquo;
              </p>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 shrink-0"
            aria-label="Clear highlighted citation"
            onClick={onClearReference}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}

      {/* Format-Specific Viewer */}
      <div className="min-h-0 flex-1">
        {document.type === "PDF" && (
          <PdfSourceViewer
            documentId={document.id}
            filename={document.originalFilename}
            activeReference={activeReference}
          />
        )}
        {document.type === "IMAGE" && (
          <ImageSourceViewer
            documentId={document.id}
            filename={document.originalFilename}
            activeReference={activeReference}
          />
        )}
        {document.type === "PPTX" && (
          <SlideDeckViewer units={units} activeReference={activeReference} />
        )}
        {document.type === "DOCX" && (
          <DocxSourceViewer units={units} activeReference={activeReference} />
        )}
      </div>
    </div>
  );
}
