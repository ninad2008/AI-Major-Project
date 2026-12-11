"use client";

import * as React from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/layout/empty-state";
import { cn } from "@/lib/utils";
import type { OutputFileNode } from "@/lib/automation/types";

interface OutputsFileBrowserProps {
  nodes: OutputFileNode[];
  totalFiles: number;
  totalBytes: number;
}

function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileIconForExt(ext?: string) {
  switch (ext) {
    case ".json":
      return FileCode2;
    case ".csv":
    case ".xlsx":
      return FileSpreadsheet;
    default:
      return FileText;
  }
}

function collectInitialExpanded(nodes: OutputFileNode[], depth = 0, out = new Set<string>()) {
  for (const n of nodes) {
    if (n.kind === "directory" && depth < 3) {
      out.add(n.relativePath);
      if (n.children) collectInitialExpanded(n.children, depth + 1, out);
    }
  }
  return out;
}

export function OutputsFileBrowser({ nodes, totalFiles, totalBytes }: OutputsFileBrowserProps) {
  const [expandedDirs, setExpandedDirs] = React.useState<Set<string>>(() =>
    collectInitialExpanded(nodes)
  );
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);
  const [previewData, setPreviewData] = React.useState<{
    filename: string;
    relativePath: string;
    isBinary: boolean;
    content: string | null;
    sizeBytes: number;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);

  const toggleDir = (relPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
  };

  const handleSelectFile = React.useCallback(async (relPath: string) => {
    setSelectedPath(relPath);
    setLoadingPreview(true);
    try {
      const res = await fetch(
        `/api/automation/files/download?path=${encodeURIComponent(relPath)}&preview=1`
      );
      if (!res.ok) throw new Error("Could not load file preview.");
      const data = await res.json();
      setPreviewData(data);
    } catch {
      setPreviewData({
        filename: relPath.split("/").pop() ?? relPath,
        relativePath: relPath,
        isBinary: false,
        content: "Unable to preview this file. Use the Download button to open it locally.",
        sizeBytes: 0,
      });
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  const renderTree = (list: OutputFileNode[], depth = 0): React.ReactNode => {
    return list.map((node) => {
      if (node.kind === "directory") {
        const isOpen = expandedDirs.has(node.relativePath);
        return (
          <div key={node.relativePath}>
            <div
              className="hover:bg-muted/60 group flex items-center justify-between rounded-md px-2 py-1.5 text-xs"
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
            >
              <button
                type="button"
                onClick={() => toggleDir(node.relativePath)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium"
                aria-expanded={isOpen}
              >
                {isOpen ? (
                  <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
                )}
                {isOpen ? (
                  <FolderOpen className="text-primary size-3.5 shrink-0" />
                ) : (
                  <Folder className="text-primary size-3.5 shrink-0" />
                )}
                <span className="truncate">{node.name}</span>
              </button>

              <a
                href={`/api/automation/files/zip?dir=${encodeURIComponent(node.relativePath)}`}
                className="text-muted-foreground hover:text-primary ml-2 hidden shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] group-hover:inline-flex"
                title={`Download ${node.name} as ZIP`}
              >
                <Archive className="size-3" />
                ZIP
              </a>
            </div>
            {isOpen && node.children && node.children.length > 0 && (
              <div>{renderTree(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const Icon = fileIconForExt(node.extension);
      const isSelected = selectedPath === node.relativePath;

      return (
        <div
          key={node.relativePath}
          className={cn(
            "group flex items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors",
            isSelected ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted/60"
          )}
          style={{ paddingLeft: `${depth * 14 + 24}px` }}
        >
          <button
            type="button"
            onClick={() => void handleSelectFile(node.relativePath)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          >
            <Icon className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
            <span className="truncate font-mono text-[11.5px]">{node.name}</span>
            <span className="text-muted-foreground shrink-0 font-mono text-[10px]">
              {formatBytes(node.sizeBytes)}
            </span>
          </button>

          <a
            href={`/api/automation/files/download?path=${encodeURIComponent(node.relativePath)}`}
            className="text-muted-foreground hover:text-primary ml-2 shrink-0 rounded p-1"
            aria-label={`Download ${node.name}`}
            title={`Download ${node.name}`}
          >
            <Download className="size-3.5" />
          </a>
        </div>
      );
    });
  };

  if (totalFiles === 0) {
    return (
      <EmptyState
        icon={<Folder className="size-6" />}
        title="No output files generated yet"
        description="Once a document finishes processing—or when you click Export All Ready Documents above—StudyLens automatically saves summary.md, key_points.md, extracted.json, and the master XLSX/CSV index into /outputs."
      />
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Recursive Folder Browser */}
      <Card className="lg:col-span-5">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-sm font-semibold">Server `/outputs` Directory</CardTitle>
            <CardDescription className="text-xs">
              {totalFiles} file{totalFiles === 1 ? "" : "s"} · {formatBytes(totalBytes)}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <a href="/api/automation/files/zip">
              <Archive className="mr-1.5 size-3.5" aria-hidden="true" />
              ZIP All
            </a>
          </Button>
        </CardHeader>
        <CardContent className="max-h-[480px] overflow-y-auto border-t pt-3">
          <div className="space-y-0.5">{renderTree(nodes)}</div>
        </CardContent>
      </Card>

      {/* Right: File Preview & Single-File Download */}
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <div className="min-w-0">
            <CardTitle className="truncate font-mono text-sm">
              {previewData ? previewData.relativePath : "Select a file to preview"}
            </CardTitle>
            <CardDescription className="text-xs">
              {previewData
                ? `${formatBytes(previewData.sizeBytes)} · Click Download to save locally`
                : "Click any summary.md, key_points.md, extracted.json, or master-index.csv on the left."}
            </CardDescription>
          </div>
          {previewData && (
            <Button size="sm" asChild className="shrink-0">
              <a
                href={`/api/automation/files/download?path=${encodeURIComponent(
                  previewData.relativePath
                )}`}
              >
                <Download className="mr-1.5 size-3.5" aria-hidden="true" />
                Download
              </a>
            </Button>
          )}
        </CardHeader>

        <CardContent className="border-t pt-3">
          {loadingPreview ? (
            <div className="text-muted-foreground flex h-64 items-center justify-center gap-2 text-xs">
              <Loader2 className="size-4 animate-spin" /> Loading file preview…
            </div>
          ) : !previewData ? (
            <div className="text-muted-foreground flex h-64 flex-col items-center justify-center gap-2 text-center text-xs">
              <FileText className="size-7 opacity-40" />
              <p>Choose a generated output file from the folder tree to inspect its contents.</p>
            </div>
          ) : previewData.isBinary ? (
            <div className="bg-muted/40 flex h-64 flex-col items-center justify-center gap-3 rounded-lg border p-6 text-center">
              <FileSpreadsheet className="text-primary size-8" />
              <div className="space-y-1">
                <p className="text-sm font-semibold">{previewData.filename}</p>
                <p className="text-muted-foreground text-xs">
                  Excel workbook (OOXML `.xlsx`) ready for Microsoft Excel, Apple Numbers, or Google
                  Sheets.
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[11px]">
                {formatBytes(previewData.sizeBytes)}
              </Badge>
              <Button size="sm" asChild>
                <a
                  href={`/api/automation/files/download?path=${encodeURIComponent(
                    previewData.relativePath
                  )}`}
                >
                  <Download className="mr-1.5 size-3.5" />
                  Download XLSX Workbook
                </a>
              </Button>
            </div>
          ) : (
            <pre className="bg-muted/40 max-h-[420px] overflow-auto rounded-lg border p-3.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">
              {previewData.content}
            </pre>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
