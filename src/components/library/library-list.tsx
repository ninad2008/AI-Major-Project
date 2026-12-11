"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ExternalLink,
  FilePlus2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  ImageIcon,
  Library,
  Presentation,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { formatFileSize, type DocumentFormat } from "@/lib/upload-validation";
import type { DocumentQualityRating } from "@/lib/document-quality";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { QualityBadge } from "@/components/workspace/quality-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/layout/empty-state";

export interface LibraryDocumentRow {
  id: string;
  title: string;
  originalFilename: string;
  type: DocumentFormat;
  sizeBytes: number;
  pageCount: number;
  requiresVisionOcr: boolean;
  scanQuality: "HIGH" | "MEDIUM" | "LOW" | null;
  qualityRating: DocumentQualityRating | null;
  status: string;
  createdAt: string;
  collection: { id: string; name: string; color: string } | null;
  _count: {
    sourceUnits: number;
    embeddedAssets: number;
    citations: number;
  };
}

function FormatIcon({ type }: { type: DocumentFormat }) {
  switch (type) {
    case "PDF":
      return <FileText className="size-4" aria-hidden="true" />;
    case "DOCX":
      return <FileSpreadsheet className="size-4" aria-hidden="true" />;
    case "PPTX":
      return <Presentation className="size-4" aria-hidden="true" />;
    case "IMAGE":
      return <ImageIcon className="size-4" aria-hidden="true" />;
  }
}

export function LibraryList({ initialDocuments }: { initialDocuments: LibraryDocumentRow[] }) {
  const [documents, setDocuments] = React.useState(initialDocuments);
  const [formatFilter, setFormatFilter] = React.useState<"ALL" | DocumentFormat>("ALL");
  const [ocrOnly, setOcrOnly] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const filtered = documents.filter((doc) => {
    if (formatFilter !== "ALL" && doc.type !== formatFilter) return false;
    if (ocrOnly && !doc.requiresVisionOcr) return false;
    return true;
  });

  const handleDelete = async (doc: LibraryDocumentRow) => {
    setDeletingId(doc.id);
    try {
      const response = await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to delete document.");
      }
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      toast.success(`Deleted "${doc.title}"`);
    } catch (error) {
      toast.error("Could not delete document", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setDeletingId(null);
    }
  };

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<Library className="size-6" />}
        title="Your document library is empty"
        description="Upload PDFs, Word documents, presentation slides, or scanned images to parse text, extract embedded visuals, and detect scanned pages automatically."
        action={
          <Button asChild size="sm">
            <Link href="/documents/new">
              <FilePlus2 className="size-4" aria-hidden="true" />
              Upload First Document
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by format"
        >
          {(["ALL", "PDF", "DOCX", "PPTX", "IMAGE"] as const).map((fmt) => (
            <Button
              key={fmt}
              type="button"
              size="sm"
              variant={formatFilter === fmt ? "default" : "outline"}
              onClick={() => setFormatFilter(fmt)}
            >
              {fmt === "ALL" ? `All (${documents.length})` : fmt}
            </Button>
          ))}
        </div>

        <Button
          type="button"
          size="sm"
          variant={ocrOnly ? "subtle" : "outline"}
          aria-pressed={ocrOnly}
          onClick={() => setOcrOnly((prev) => !prev)}
        >
          <AlertTriangle className="size-3.5" aria-hidden="true" />
          Vision / OCR Flagged Only
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          compact
          icon={<Library className="size-5" />}
          title="No documents match these filters"
          description="Clear the format or OCR filter to see all uploaded documents."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setFormatFilter("ALL");
                setOcrOnly(false);
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((doc) => (
            <Card key={doc.id} className="flex h-full flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="border-border bg-muted text-primary flex size-9 shrink-0 items-center justify-center rounded-lg border">
                      <FormatIcon type={doc.type} />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">{doc.title}</CardTitle>
                      <CardDescription className="truncate font-mono text-xs">
                        {doc.originalFilename} · {formatFileSize(doc.sizeBytes)}
                      </CardDescription>
                    </div>
                  </div>
                  <Badge variant={doc.status === "FAILED" ? "destructive" : "verified"}>
                    {doc.status}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="flex flex-wrap items-center gap-1.5 pt-0">
                <Badge variant="outline" className="font-mono text-[11px]">
                  {doc.type}
                </Badge>
                <QualityBadge rating={doc.qualityRating} />
                <Badge variant="secondary">
                  {doc._count.sourceUnits}{" "}
                  {doc.type === "PPTX" ? "slides" : doc.type === "DOCX" ? "sections" : "pages"}
                </Badge>
                {doc._count.embeddedAssets > 0 && (
                  <Badge variant="secondary">{doc._count.embeddedAssets} images</Badge>
                )}
                {doc.requiresVisionOcr && (
                  <Badge variant="warning">
                    <AlertTriangle aria-hidden="true" />
                    Vision / OCR ({doc.scanQuality ?? "SCAN"})
                  </Badge>
                )}
                {doc.collection && <Badge variant="subtle">{doc.collection.name}</Badge>}
              </CardContent>

              <CardFooter className="mt-auto">
                <div className="flex items-center gap-1.5">
                  <Button asChild size="sm" variant="subtle">
                    <Link href={`/documents/${doc.id}`}>
                      <FileSearch className="size-3.5" aria-hidden="true" />
                      Open Results
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/api/documents/${doc.id}/file`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      Source
                    </Link>
                  </Button>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  isLoading={deletingId === doc.id}
                  onClick={() => void handleDelete(doc)}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`Delete ${doc.title}`}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
