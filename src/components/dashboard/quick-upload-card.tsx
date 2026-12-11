"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FileUp, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  FILE_INPUT_ACCEPT,
  MAX_UPLOAD_SIZE_MB,
  validateFileMetadata,
} from "@/lib/upload-validation";

interface QuickUploadCardProps {
  collections: Array<{ id: string; name: string }>;
}

export function QuickUploadCard({ collections }: QuickUploadCardProps) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [selectedCourseId, setSelectedCourseId] = React.useState("");

  const uploadFile = React.useCallback(
    async (file: File) => {
      const check = validateFileMetadata(file);
      if (!check.ok) {
        toast.error("Unsupported file", { description: check.error });
        return;
      }

      setUploading(true);
      try {
        const formData = new FormData();
        formData.append("file", file);
        if (selectedCourseId) {
          formData.append("collectionId", selectedCourseId);
        }

        const res = await fetch("/api/documents", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message ?? "Upload failed.");
        }

        const docId: string | undefined = data?.data?.document?.id ?? data?.document?.id;
        toast.success(`Uploaded ${file.name}`, {
          description: "Background parsing and multimodal extraction started.",
        });

        if (docId) {
          router.push(`/documents/${docId}`);
        } else {
          router.refresh();
        }
      } catch (err) {
        toast.error("Quick upload failed", {
          description: err instanceof Error ? err.message : "Please try again.",
        });
      } finally {
        setUploading(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [router, selectedCourseId]
  );

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    void uploadFile(files[0]);
  };

  return (
    <Card
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        "border-dashed transition-colors",
        dragging ? "border-primary bg-primary/5" : "border-border/90"
      )}
    >
      <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
            {uploading ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <FileUp className="size-5" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              Quick Upload
              <span className="text-muted-foreground font-mono text-[11px] font-normal">
                (PDF, DOCX, PPTX, PNG, JPG, WEBP · max {MAX_UPLOAD_SIZE_MB}MB)
              </span>
            </p>
            <p className="text-muted-foreground text-xs">
              Drop a lecture slide deck, syllabus scan, or assignment brief here to start parsing
              &amp; source-verified extraction immediately.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {collections.length > 0 && (
            <select
              aria-label="Assign course collection"
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              disabled={uploading}
              className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs"
            >
              <option value="">Auto course</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <input
            ref={inputRef}
            type="file"
            accept={FILE_INPUT_ACCEPT}
            className="sr-only"
            aria-label="Quick upload academic document"
            onChange={(e) => handleFiles(e.target.files)}
          />

          <Button size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
            <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
            {uploading ? "Uploading…" : "Choose File"}
          </Button>

          <Button variant="ghost" size="sm" asChild>
            <Link href="/documents/new">
              Multi-file
              <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
