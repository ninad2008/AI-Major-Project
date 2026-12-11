"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  ImageIcon,
  Layers,
  Loader2,
  Presentation,
  RotateCcw,
  ScanEye,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  deriveDefaultTitle,
  FILE_INPUT_ACCEPT,
  formatFileSize,
  validateFileMetadata,
  type DocumentFormat,
} from "@/lib/upload-validation";
import { generateClientFilePreview, type ClientFilePreview } from "@/lib/client-file-preview";
import type { ProcessingJobSnapshot } from "@/lib/pipeline/types";
import { JobPipelineTracker } from "@/components/pipeline/job-pipeline-tracker";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

export interface CollectionOption {
  id: string;
  name: string;
  color: string;
  _count?: { documents: number };
}

interface UploadedDocumentResult {
  id: string;
  title: string;
  originalFilename: string;
  type: DocumentFormat;
  status: string;
  job: ProcessingJobSnapshot;
}

type QueueStatus = "queued" | "uploading" | "done" | "error";

interface QueuedFileItem {
  localId: string;
  file: File;
  format: DocumentFormat;
  title: string;
  preview: ClientFilePreview | null;
  previewLoading: boolean;
  status: QueueStatus;
  progress: number;
  errorMessage?: string;
  result?: UploadedDocumentResult;
}

const COURSE_COLORS = ["#1B5E63", "#2E6F5E", "#6B4E71", "#9A5B06", "#355C7D", "#8B3A3A"];

function FormatIcon({ format, className }: { format: DocumentFormat; className?: string }) {
  switch (format) {
    case "PDF":
      return <FileText className={className} aria-hidden="true" />;
    case "DOCX":
      return <FileSpreadsheet className={className} aria-hidden="true" />;
    case "PPTX":
      return <Presentation className={className} aria-hidden="true" />;
    case "IMAGE":
      return <ImageIcon className={className} aria-hidden="true" />;
  }
}

export function NewDocumentUploader({
  initialCollections,
  maxUploadSizeMb,
}: {
  initialCollections: CollectionOption[];
  maxUploadSizeMb: number;
}) {
  const maxBytes = maxUploadSizeMb * 1024 * 1024;
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = React.useRef<Set<string>>(new Set());

  const [collections, setCollections] = React.useState<CollectionOption[]>(initialCollections);
  const [selectedCollectionId, setSelectedCollectionId] = React.useState<string>("");
  const [isDragging, setIsDragging] = React.useState(false);
  const [items, setItems] = React.useState<QueuedFileItem[]>([]);
  const [rejectionErrors, setRejectionErrors] = React.useState<string[]>([]);
  const [isUploadingAll, setIsUploadingAll] = React.useState(false);

  // Inline create-course dialog state
  const [courseDialogOpen, setCourseDialogOpen] = React.useState(false);
  const [newCourseName, setNewCourseName] = React.useState("");
  const [newCourseColor, setNewCourseColor] = React.useState(COURSE_COLORS[0]);
  const [creatingCourse, setCreatingCourse] = React.useState(false);

  React.useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const addFiles = React.useCallback(
    (incoming: FileList | File[]) => {
      const files = Array.from(incoming);
      if (files.length === 0) return;

      const rejected: string[] = [];
      const accepted: QueuedFileItem[] = [];

      for (const file of files) {
        const check = validateFileMetadata(file, maxBytes);
        if (!check.ok) {
          rejected.push(check.error);
          continue;
        }

        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        accepted.push({
          localId,
          file,
          format: check.format,
          title: deriveDefaultTitle(file.name),
          preview: null,
          previewLoading: true,
          status: "queued",
          progress: 0,
        });
      }

      if (rejected.length > 0) {
        setRejectionErrors((prev) => [...rejected, ...prev].slice(0, 6));
        toast.error(`${rejected.length} file${rejected.length === 1 ? "" : "s"} rejected`, {
          description: rejected[0],
        });
      }

      if (accepted.length === 0) return;

      setItems((prev) => [...accepted, ...prev]);

      // Kick off client-side previews (PDF thumbnails, image dimensions, PPTX slide count)
      for (const entry of accepted) {
        void generateClientFilePreview(entry.file, entry.format).then((preview) => {
          if (preview?.kind === "image") {
            objectUrlsRef.current.add(preview.objectUrl);
          }
          setItems((prev) =>
            prev.map((item) =>
              item.localId === entry.localId ? { ...item, preview, previewLoading: false } : item
            )
          );
        });
      }
    },
    [maxBytes]
  );

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (event.dataTransfer.files?.length) {
      addFiles(event.dataTransfer.files);
    }
  };

  const handleRemoveItem = (localId: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target?.preview?.kind === "image") {
        URL.revokeObjectURL(target.preview.objectUrl);
        objectUrlsRef.current.delete(target.preview.objectUrl);
      }
      return prev.filter((i) => i.localId !== localId);
    });
  };

  const uploadSingleItem = React.useCallback(
    (item: QueuedFileItem): Promise<boolean> => {
      return new Promise((resolve) => {
        setItems((prev) =>
          prev.map((entry) =>
            entry.localId === item.localId
              ? { ...entry, status: "uploading", progress: 0, errorMessage: undefined }
              : entry
          )
        );

        const formData = new FormData();
        formData.append("file", item.file);
        formData.append("title", item.title.trim() || deriveDefaultTitle(item.file.name));
        if (selectedCollectionId) {
          formData.append("collectionId", selectedCollectionId);
        }

        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/documents");

        xhr.upload.onprogress = (event) => {
          if (!event.lengthComputable) return;
          const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
          setItems((prev) =>
            prev.map((entry) =>
              entry.localId === item.localId
                ? {
                    ...entry,
                    progress: pct,
                    status: "uploading",
                  }
                : entry
            )
          );
        };

        xhr.upload.onload = () => {
          setItems((prev) =>
            prev.map((entry) =>
              entry.localId === item.localId
                ? { ...entry, progress: 100, status: "uploading" }
                : entry
            )
          );
        };

        xhr.onload = () => {
          try {
            const payload = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300 && payload?.data) {
              const doc = payload.data as UploadedDocumentResult;
              setItems((prev) =>
                prev.map((entry) =>
                  entry.localId === item.localId
                    ? { ...entry, status: "done", progress: 100, result: doc }
                    : entry
                )
              );
              resolve(true);
              return;
            }
            const errMsg = payload?.error?.message ?? `Upload failed with status ${xhr.status}.`;
            setItems((prev) =>
              prev.map((entry) =>
                entry.localId === item.localId
                  ? { ...entry, status: "error", errorMessage: errMsg }
                  : entry
              )
            );
            resolve(false);
          } catch {
            setItems((prev) =>
              prev.map((entry) =>
                entry.localId === item.localId
                  ? {
                      ...entry,
                      status: "error",
                      errorMessage: "Received an invalid response from the server.",
                    }
                  : entry
              )
            );
            resolve(false);
          }
        };

        xhr.onerror = () => {
          setItems((prev) =>
            prev.map((entry) =>
              entry.localId === item.localId
                ? {
                    ...entry,
                    status: "error",
                    errorMessage: "Network error while uploading file.",
                  }
                : entry
            )
          );
          resolve(false);
        };

        xhr.send(formData);
      });
    },
    [selectedCollectionId]
  );

  const handleUploadAll = async () => {
    const pending = items.filter((item) => item.status === "queued" || item.status === "error");
    if (pending.length === 0) return;

    setIsUploadingAll(true);
    let successCount = 0;
    let failureCount = 0;

    for (const entry of pending) {
      const ok = await uploadSingleItem(entry);
      if (ok) successCount += 1;
      else failureCount += 1;
    }

    setIsUploadingAll(false);

    if (successCount > 0 && failureCount === 0) {
      toast.success(
        `Queued ${successCount} background processing ${successCount === 1 ? "job" : "jobs"}`,
        {
          description: "Live stage progress is streaming below via SSE.",
        }
      );
    } else if (successCount > 0 && failureCount > 0) {
      toast.warning(`${successCount} uploaded, ${failureCount} failed`, {
        description: "Check error details below to retry failed files.",
      });
    } else if (failureCount > 0) {
      toast.error("Upload failed", {
        description: "Review the error message on each file and retry.",
      });
    }
  };

  const handleCreateCourse = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newCourseName.trim();
    if (!trimmed) return;

    setCreatingCourse(true);
    try {
      const response = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, color: newCourseColor }),
      });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Could not create course.");
      }
      const created = body.data as CollectionOption;
      setCollections((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedCollectionId(created.id);
      setNewCourseName("");
      setCourseDialogOpen(false);
      toast.success(`Course "${created.name}" created`);
    } catch (error) {
      toast.error("Could not create course", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setCreatingCourse(false);
    }
  };

  const pendingCount = items.filter((i) => i.status === "queued" || i.status === "error").length;
  const completedCount = items.filter((i) => i.status === "done").length;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <section className="border-border flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="subtle">Multi-Format Ingestion</Badge>
            <Badge variant="outline">Max {maxUploadSizeMb} MB per file</Badge>
          </div>
          <h1 className="type-h1">Upload Academic Documents</h1>
          <p className="type-body text-muted-foreground max-w-2xl">
            Add one or multiple PDFs, Word documents, slide decks, or scanned images. StudyLens
            extracts text per page/slide, embedded visuals, and metadata—and automatically detects
            scanned PDFs for the Gemini Vision/OCR path.
          </p>
        </div>

        {completedCount > 0 && (
          <Button asChild variant="outline">
            <Link href="/library">
              <Layers className="size-4" aria-hidden="true" />
              View Library ({completedCount} new)
            </Link>
          </Button>
        )}
      </section>

      {/* Course Assignment Bar */}
      <Card>
        <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-1.5 sm:max-w-md">
            <label
              htmlFor="course-collection-select"
              className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
            >
              Assign to Course Collection (Optional)
            </label>
            <select
              id="course-collection-select"
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              className="border-input bg-background text-foreground focus-visible:outline-ring h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <option value="">Unassigned (General Library)</option>
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <Dialog open={courseDialogOpen} onOpenChange={setCourseDialogOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="self-start sm:self-end">
                <FolderPlus className="size-4" aria-hidden="true" />
                New Course
              </Button>
            </DialogTrigger>
            <DialogContent>
              <form onSubmit={handleCreateCourse} className="space-y-4">
                <DialogHeader>
                  <DialogTitle>Create Course Collection</DialogTitle>
                  <DialogDescription>
                    Group related lectures, papers, and scanned notes under a course folder.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="new-course-name" className="text-sm font-medium">
                      Course Name
                    </label>
                    <input
                      id="new-course-name"
                      type="text"
                      required
                      maxLength={80}
                      placeholder="e.g., BIO 204 — Cell Biology"
                      value={newCourseName}
                      onChange={(e) => setNewCourseName(e.target.value)}
                      className="border-input bg-background focus-visible:outline-ring h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-sm font-medium">Folder Color</span>
                    <div className="flex flex-wrap gap-2">
                      {COURSE_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setNewCourseColor(hex)}
                          aria-label={`Select color ${hex}`}
                          aria-pressed={newCourseColor === hex}
                          className={cn(
                            "size-7 cursor-pointer rounded-full border-2 transition-transform",
                            newCourseColor === hex
                              ? "border-foreground scale-110"
                              : "border-transparent"
                          )}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <DialogFooter>
                  <DialogClose asChild>
                    <Button type="button" variant="outline">
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button type="submit" isLoading={creatingCourse}>
                    Create Course
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>

      {/* Drag & Drop Zone */}
      <div
        role="region"
        aria-label="Document upload dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setIsDragging(false);
        }}
        onDrop={handleDrop}
        className={cn(
          "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-all",
          isDragging
            ? "border-primary bg-primary-subtle/50 shadow-sm"
            : "border-border bg-card hover:border-primary/50 hover:bg-muted/30"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={FILE_INPUT_ACCEPT}
          aria-label="Select academic files to upload"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) {
              addFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        <div
          aria-hidden="true"
          className={cn(
            "mb-4 flex size-14 items-center justify-center rounded-2xl border transition-colors",
            isDragging
              ? "border-primary/30 bg-primary text-primary-foreground"
              : "border-border bg-muted text-primary"
          )}
        >
          <Upload className="size-6" />
        </div>

        <h2 className="text-foreground font-serif text-xl font-semibold tracking-tight">
          {isDragging ? "Drop files to add them to your queue" : "Drag and drop study files here"}
        </h2>
        <p className="text-muted-foreground mt-1.5 max-w-lg text-sm">
          Supports multiple files at once — PDF, DOCX, PPTX, PNG, JPG, and WEBP up to{" "}
          {maxUploadSizeMb} MB each.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" onClick={() => inputRef.current?.click()}>
            <Upload className="size-4" aria-hidden="true" />
            Choose Files
          </Button>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {["PDF", "DOCX", "PPTX", "PNG", "JPG", "WEBP"].map((ext) => (
              <Badge key={ext} variant="secondary" className="font-mono text-[11px]">
                {ext}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      {/* Validation Rejection Banner */}
      {rejectionErrors.length > 0 && (
        <div
          role="alert"
          className="border-destructive/25 bg-destructive-subtle/70 text-destructive-subtle-foreground rounded-xl border p-4 text-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                Some files could not be added
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs">
                {rejectionErrors.map((err, idx) => (
                  <li key={`${err}-${idx}`}>{err}</li>
                ))}
              </ul>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Dismiss validation errors"
              onClick={() => setRejectionErrors([])}
              className="text-destructive-subtle-foreground hover:bg-destructive/10 size-7"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Upload Queue & File Previews */}
      {items.length > 0 && (
        <section aria-labelledby="queue-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="queue-heading" className="type-h2">
                Upload Queue ({items.length})
              </h2>
              <p className="type-meta">
                {pendingCount} ready to upload · {completedCount} parsed &amp; saved
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => inputRef.current?.click()}
                disabled={isUploadingAll}
              >
                Add More Files
              </Button>
              {pendingCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  isLoading={isUploadingAll}
                  onClick={() => void handleUploadAll()}
                >
                  <Upload className="size-3.5" aria-hidden="true" />
                  Upload &amp; Parse {pendingCount === 1 ? "File" : `All (${pendingCount})`}
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-4" aria-live="polite">
            {items.map((item) => (
              <Card key={item.localId} className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="border-border bg-muted text-primary flex size-10 shrink-0 items-center justify-center rounded-lg border">
                        <FormatIcon format={item.format} className="size-5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        {item.status === "queued" || item.status === "error" ? (
                          <div className="space-y-1">
                            <label htmlFor={`title-${item.localId}`} className="sr-only">
                              Document title for {item.file.name}
                            </label>
                            <input
                              id={`title-${item.localId}`}
                              type="text"
                              value={item.title}
                              maxLength={160}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((entry) =>
                                    entry.localId === item.localId
                                      ? { ...entry, title: e.target.value }
                                      : entry
                                  )
                                )
                              }
                              className="border-input bg-background text-foreground focus-visible:outline-ring h-8 w-full max-w-md rounded-md border px-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                            />
                          </div>
                        ) : (
                          <CardTitle className="truncate text-base">{item.title}</CardTitle>
                        )}
                        <CardDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="truncate font-mono">{item.file.name}</span>
                          <span>·</span>
                          <span>{formatFileSize(item.file.size)}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {item.format}
                          </Badge>
                        </CardDescription>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {item.status === "queued" && <Badge variant="secondary">Queued</Badge>}
                      {item.status === "uploading" && (
                        <Badge variant="subtle">
                          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                          Uploading {item.progress}%
                        </Badge>
                      )}
                      {item.status === "done" && (
                        <Badge variant="verified">
                          <CheckCircle2 aria-hidden="true" />
                          Uploaded
                        </Badge>
                      )}
                      {item.status === "error" && (
                        <Badge variant="destructive">
                          <AlertCircle aria-hidden="true" />
                          Failed
                        </Badge>
                      )}

                      {item.status === "queued" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isUploadingAll}
                          onClick={() => void uploadSingleItem(item)}
                        >
                          Upload
                        </Button>
                      )}
                      {item.status === "error" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isUploadingAll}
                          onClick={() => void uploadSingleItem(item)}
                        >
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                          Retry
                        </Button>
                      )}
                      {item.status !== "uploading" && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove ${item.file.name} from queue`}
                          onClick={() => handleRemoveItem(item.localId)}
                          className="text-muted-foreground hover:text-destructive size-8"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 pt-0">
                  {/* Progress Bar */}
                  {item.status === "uploading" && (
                    <div className="space-y-1.5">
                      <div className="text-muted-foreground flex items-center justify-between text-xs">
                        <span>Uploading file &amp; queuing background pipeline…</span>
                        <span className="font-mono">{item.progress}%</span>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={item.progress}
                        aria-label={`Upload progress for ${item.file.name}`}
                        className="bg-muted h-2 w-full overflow-hidden rounded-full"
                      >
                        <div
                          className="bg-primary h-full rounded-full transition-all duration-200"
                          style={{ width: `${Math.max(item.progress, 6)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Error Message */}
                  {item.status === "error" && item.errorMessage && (
                    <div
                      role="alert"
                      className="border-destructive/25 bg-destructive-subtle/60 text-destructive-subtle-foreground rounded-lg border px-3.5 py-2.5 text-xs"
                    >
                      {item.errorMessage}
                    </div>
                  )}

                  {/* Client-Side File Preview Strip */}
                  {item.previewLoading ? (
                    <div className="border-border/70 bg-muted/35 flex items-center gap-3 rounded-lg border p-3">
                      <Skeleton className="h-20 w-16 rounded-md" />
                      <div className="space-y-2">
                        <Skeleton className="h-3.5 w-36" />
                        <Skeleton className="h-3 w-48" />
                      </div>
                    </div>
                  ) : (
                    item.preview && (
                      <div className="border-border/80 bg-muted/30 rounded-lg border p-3.5">
                        {item.preview.kind === "pdf" && (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="text-foreground font-medium">
                                PDF Page Thumbnails
                              </span>
                              <Badge variant="citation">
                                {item.preview.pageCount}{" "}
                                {item.preview.pageCount === 1 ? "page" : "pages"}
                              </Badge>
                            </div>
                            {item.preview.thumbnails.length > 0 && (
                              <div className="flex flex-wrap gap-3">
                                {item.preview.thumbnails.map((thumb) => (
                                  <figure
                                    key={thumb.pageNumber}
                                    className="flex flex-col items-center gap-1"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={thumb.dataUrl}
                                      alt={`Preview of page ${thumb.pageNumber} of ${item.file.name}`}
                                      className="border-border h-28 w-auto rounded-md border bg-white object-contain shadow-2xs"
                                    />
                                    <figcaption className="text-muted-foreground font-mono text-[10px]">
                                      p. {thumb.pageNumber}
                                    </figcaption>
                                  </figure>
                                ))}
                                {item.preview.pageCount > item.preview.thumbnails.length && (
                                  <div className="border-border bg-card text-muted-foreground flex h-28 w-20 items-center justify-center rounded-md border border-dashed text-center font-mono text-xs">
                                    +{item.preview.pageCount - item.preview.thumbnails.length} more
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {item.preview.kind === "image" && (
                          <div className="flex flex-wrap items-center gap-4">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.preview.objectUrl}
                              alt={`Preview of ${item.file.name}`}
                              className="border-border bg-card h-24 w-32 rounded-md border object-cover shadow-2xs"
                            />
                            <div className="space-y-1 text-xs">
                              <p className="text-foreground font-medium">Image Preview Ready</p>
                              {item.preview.width && item.preview.height && (
                                <p className="text-muted-foreground font-mono">
                                  {item.preview.width} × {item.preview.height} px
                                </p>
                              )}
                              <Badge variant="warning">
                                <ScanEye aria-hidden="true" />
                                Queued for Gemini Vision / OCR
                              </Badge>
                            </div>
                          </div>
                        )}

                        {item.preview.kind === "pptx" && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <Presentation className="text-primary size-4" aria-hidden="true" />
                              <span className="text-foreground font-medium">
                                PowerPoint Deck Inspected
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="citation">
                                {item.preview.slideCount}{" "}
                                {item.preview.slideCount === 1 ? "slide" : "slides"}
                              </Badge>
                              {item.preview.embeddedMediaCount > 0 && (
                                <Badge variant="secondary">
                                  {item.preview.embeddedMediaCount} embedded{" "}
                                  {item.preview.embeddedMediaCount === 1 ? "image" : "images"}
                                </Badge>
                              )}
                            </div>
                          </div>
                        )}

                        {item.preview.kind === "docx" && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <FileSpreadsheet className="text-primary size-4" aria-hidden="true" />
                              <span className="text-foreground font-medium">
                                Word Document Inspected
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {item.preview.estimatedPages && (
                                <Badge variant="citation">
                                  ~{item.preview.estimatedPages}{" "}
                                  {item.preview.estimatedPages === 1 ? "page" : "pages"}
                                </Badge>
                              )}
                              {item.preview.embeddedMediaCount > 0 && (
                                <Badge variant="secondary">
                                  {item.preview.embeddedMediaCount} embedded{" "}
                                  {item.preview.embeddedMediaCount === 1 ? "image" : "images"}
                                </Badge>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  )}

                  {/* Live Background Processing Pipeline Tracker (SSE + Retry per Step) */}
                  {item.status === "done" && item.result?.job && (
                    <JobPipelineTracker initialJob={item.result.job} compact showOpenDocumentLink />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
