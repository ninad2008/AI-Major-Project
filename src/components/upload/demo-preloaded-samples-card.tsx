"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clapperboard,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Presentation,
  RotateCcw,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDemoMode } from "@/components/layout/demo-mode-controller";

function DocIcon({ type }: { type: "PDF" | "DOCX" | "PPTX" | "IMAGE" }) {
  switch (type) {
    case "PPTX":
      return <Presentation className="text-primary size-4 shrink-0" aria-hidden="true" />;
    case "IMAGE":
      return <ImageIcon className="text-primary size-4 shrink-0" aria-hidden="true" />;
    case "DOCX":
      return <FileSpreadsheet className="text-primary size-4 shrink-0" aria-hidden="true" />;
    default:
      return <FileText className="text-primary size-4 shrink-0" aria-hidden="true" />;
  }
}

function qualityLabel(q: "READABLE" | "PARTIALLY_READABLE" | "POOR" | null) {
  if (q === "POOR") return { text: "Poor quality", variant: "destructive" as const };
  if (q === "PARTIALLY_READABLE")
    return { text: "Partially readable", variant: "secondary" as const };
  return { text: "Readable", variant: "outline" as const };
}

export function DemoUploadBanner() {
  const { status, busyAction, activateDemo, resetDemo } = useDemoMode();

  if (!status.active) {
    return (
      <Card className="border-primary/30 bg-primary-subtle/30 mb-6">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="bg-primary/15 text-primary mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg">
              <Clapperboard className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Recording a walkthrough or testing offline?</p>
              <p className="text-muted-foreground text-xs">
                Turn on <strong>Demo Mode</strong> to preload all 5 bundled academic sample files
                with processed results, source citations, Prompt Lab comparisons, test cases,
                automation exports, and workflow metrics — zero waiting on API calls.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            className="shrink-0 gap-1.5"
            disabled={busyAction !== null}
            onClick={() => void activateDemo()}
          >
            {busyAction === "load" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-3.5" aria-hidden="true" />
            )}
            <span>{busyAction === "load" ? "Preloading…" : "Enable Demo Mode"}</span>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const orderedSlugs = [
    "clean-pdf-lecture-notes",
    "scanned-pdf-syllabus",
    "docx-assignment-brief",
    "pptx-slides-with-diagrams",
    "blurry-whiteboard-timetable",
  ];
  const orderedDocs = orderedSlugs
    .map((slug) => status.documents.find((d) => d.slug === slug))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  return (
    <Card className="border-primary/35 bg-primary-subtle/25 mb-6">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge className="gap-1">
              <Clapperboard className="size-3" aria-hidden="true" />
              Demo Mode Active
            </Badge>
            <CardTitle className="text-base">5 Preloaded Sample Documents Ready</CardTitle>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-xs"
            disabled={busyAction !== null}
            onClick={() => void resetDemo()}
          >
            {busyAction === "reset" ? (
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="size-3" aria-hidden="true" />
            )}
            <span>Reset Samples</span>
          </Button>
        </div>
        <CardDescription className="text-xs">
          Skip live upload wait times — jump directly into any pre-processed sample document below,
          or upload your own file beneath to demonstrate live ingestion.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {orderedDocs.map((doc) => {
            const q = qualityLabel(doc.qualityRating);
            return (
              <Link
                key={doc.id}
                href={`/documents/${doc.id}?tab=summary`}
                className="border-border/80 bg-card hover:border-primary/50 group flex flex-col justify-between rounded-xl border p-3 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <DocIcon type={doc.type} />
                      <Badge variant="secondary" className="text-[10px]">
                        {doc.type}
                      </Badge>
                      {doc.routePath && (
                        <Badge variant="outline" className="text-[10px] uppercase">
                          {doc.routePath}
                        </Badge>
                      )}
                    </div>
                    <Badge variant={q.variant} className="text-[10px]">
                      {q.text}
                    </Badge>
                  </div>
                  <p className="group-hover:text-primary line-clamp-1 text-xs font-semibold">
                    {doc.title}
                  </p>
                  <p className="text-muted-foreground truncate font-mono text-[10px]">
                    {doc.filename}
                  </p>
                </div>
                <div className="text-primary mt-2 flex items-center gap-1 text-[11px] font-medium">
                  <span>Open processed results</span>
                  <ArrowRight
                    className="size-3 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
