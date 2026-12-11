"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertOctagon, AlertTriangle, FileEdit, ScanEye, Upload, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { FILE_INPUT_ACCEPT } from "@/lib/upload-validation";
import type {
  DocumentDiagnostic,
  DocumentQualityRating,
  RecommendedNextStep,
} from "@/lib/document-quality";
import type { ProcessingJobSnapshot } from "@/lib/pipeline/types";
import type { SourceUnitView } from "@/components/viewer/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { QualityBadge } from "@/components/workspace/quality-badge";

export function DocumentDiagnosticsCard({
  documentId,
  qualityRating,
  diagnostics,
  initialManualNotes,
  units,
  onJobStarted,
}: {
  documentId: string;
  qualityRating: DocumentQualityRating | null;
  diagnostics: DocumentDiagnostic[];
  initialManualNotes: string | null;
  units: SourceUnitView[];
  onJobStarted: (job: ProcessingJobSnapshot) => void;
}) {
  const router = useRouter();
  const replaceInputRef = React.useRef<HTMLInputElement | null>(null);

  const [retryingVision, setRetryingVision] = React.useState(false);
  const [replacingFile, setReplacingFile] = React.useState(false);
  const [editDialogOpen, setEditDialogOpen] = React.useState(false);
  const [manualNotes, setManualNotes] = React.useState(initialManualNotes ?? "");
  const [selectedUnitIndex, setSelectedUnitIndex] = React.useState<number>(
    units[0]?.unitIndex ?? 1
  );
  const [unitDrafts, setUnitDrafts] = React.useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    for (const u of units) {
      init[u.unitIndex] = u.textContent;
    }
    return init;
  });
  const [savingManual, setSavingManual] = React.useState(false);

  if (diagnostics.length === 0) {
    return null;
  }

  const hasError = diagnostics.some((d) => d.severity === "error");
  const recommendedSet = new Set<RecommendedNextStep>();
  for (const d of diagnostics) {
    for (const action of d.recommendedActions) {
      recommendedSet.add(action);
    }
  }

  const canRetryVision =
    recommendedSet.has("retry_vision") &&
    !diagnostics.some((d) => d.code === "PASSWORD_PROTECTED_PDF" || d.code === "CORRUPTED_FILE");

  const handleRetryVision = async () => {
    setRetryingVision(true);
    try {
      const response = await fetch(`/api/documents/${documentId}/reprocess`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceVision: true }),
      });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Could not start Vision Mode reprocessing.");
      }
      onJobStarted(body.data as ProcessingJobSnapshot);
      toast.success("Retrying with Gemini Vision Mode", {
        description: "Re-running all prompts through the multimodal vision/OCR path.",
      });
    } catch (err) {
      toast.error("Vision retry failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setRetryingVision(false);
    }
  };

  const handleReplaceFile = async (file: File) => {
    setReplacingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`/api/documents/${documentId}/replace`, {
        method: "POST",
        body: formData,
      });
      const body = await response.json();
      if (!response.ok || !body?.data?.job) {
        throw new Error(body?.error?.message ?? "Replacement upload failed.");
      }
      onJobStarted(body.data.job as ProcessingJobSnapshot);
      toast.success("Replacement file uploaded", {
        description: "Restarting parsing and extraction pipeline.",
      });
      router.refresh();
    } catch (err) {
      toast.error("Could not replace file", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setReplacingFile(false);
    }
  };

  const handleSaveManualEdit = async (reanalyze: boolean) => {
    setSavingManual(true);
    try {
      const unitEdits = Object.entries(unitDrafts)
        .filter(([idx, text]) => {
          const original = units.find((u) => u.unitIndex === Number(idx))?.textContent ?? "";
          return text !== original;
        })
        .map(([idx, textContent]) => ({
          unitIndex: Number(idx),
          textContent,
        }));

      const response = await fetch(`/api/documents/${documentId}/manual-edit`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manualNotes,
          unitEdits,
          reanalyze,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Could not save manual edits.");
      }

      setEditDialogOpen(false);
      if (body.data.job) {
        onJobStarted(body.data.job as ProcessingJobSnapshot);
        toast.success("Manual edits saved & analysis started");
      } else {
        toast.success("Manual notes saved to database");
      }
      router.refresh();
    } catch (err) {
      toast.error("Failed to save manual edits", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setSavingManual(false);
    }
  };

  return (
    <>
      <section
        role="alert"
        aria-label="Document readability and input warnings"
        className={cn(
          "space-y-3 rounded-2xl border p-4 sm:p-5",
          hasError
            ? "border-destructive/35 bg-destructive-subtle/50"
            : "border-warning/35 bg-warning-subtle/55"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className={cn(
                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
                hasError
                  ? "bg-destructive-subtle text-destructive-subtle-foreground"
                  : "bg-warning-subtle text-warning-subtle-foreground"
              )}
            >
              {hasError ? (
                <AlertOctagon className="size-4" />
              ) : (
                <AlertTriangle className="size-4" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-foreground text-sm font-semibold">
                  {hasError
                    ? "Document Input Issue Detected"
                    : "Readability Advisory — Verify Carefully"}
                </h2>
                <QualityBadge rating={qualityRating} />
              </div>
              <p className="text-muted-foreground text-xs">
                StudyLens detected difficult input characteristics below and will never fabricate
                unreadable or missing information.
              </p>
            </div>
          </div>
        </div>

        {/* Individual Diagnostic Items */}
        <ul className="space-y-2.5">
          {diagnostics.map((diag, idx) => (
            <li
              key={`${diag.code}-${idx}`}
              className="border-border/80 bg-card/85 space-y-1.5 rounded-xl border p-3.5 text-xs"
            >
              <p className="text-foreground font-semibold">{diag.title}</p>
              <p className="text-muted-foreground leading-relaxed">{diag.explanation}</p>
              <p className="bg-muted/60 text-foreground/90 rounded-md px-2.5 py-1.5 leading-relaxed">
                <span className="font-semibold">What the AI could / couldn&apos;t read:</span>{" "}
                {diag.aiReadableScope}
              </p>
            </li>
          ))}
        </ul>

        {/* Next-Step Action Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            ref={replaceInputRef}
            type="file"
            accept={FILE_INPUT_ACCEPT}
            aria-label="Choose a replacement file to re-upload"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleReplaceFile(file);
                e.target.value = "";
              }
            }}
          />

          <Button
            type="button"
            size="sm"
            variant={hasError ? "default" : "outline"}
            isLoading={replacingFile}
            onClick={() => replaceInputRef.current?.click()}
          >
            <Upload className="size-3.5" aria-hidden="true" />
            Re-upload File
          </Button>

          {canRetryVision && (
            <Button
              type="button"
              size="sm"
              variant="subtle"
              isLoading={retryingVision}
              onClick={() => void handleRetryVision()}
            >
              <ScanEye className="size-3.5" aria-hidden="true" />
              Retry with Vision Mode
            </Button>
          )}

          <Button type="button" size="sm" variant="outline" onClick={() => setEditDialogOpen(true)}>
            <FileEdit className="size-3.5" aria-hidden="true" />
            Edit Manually
          </Button>
        </div>
      </section>

      {/* Manual Edit & Transcription Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Source Text &amp; Manual Notes</DialogTitle>
            <DialogDescription>
              Correct unreadable OCR passages or paste clean notes for encrypted/corrupted pages.
              Saved edits persist in SQLite and can optionally trigger a fresh AI extraction.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {units.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="manual-unit-select"
                    className="text-muted-foreground text-xs font-semibold uppercase"
                  >
                    Edit Parsed Page / Slide Text
                  </label>
                  <select
                    id="manual-unit-select"
                    value={selectedUnitIndex}
                    onChange={(e) => setSelectedUnitIndex(Number(e.target.value))}
                    className="border-input bg-background text-foreground h-8 rounded-md border px-2 text-xs"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.unitIndex}>
                        {u.unitLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={5}
                  value={unitDrafts[selectedUnitIndex] ?? ""}
                  onChange={(e) =>
                    setUnitDrafts((prev) => ({
                      ...prev,
                      [selectedUnitIndex]: e.target.value,
                    }))
                  }
                  placeholder="Enter or fix text extracted from this page or slide…"
                  className="border-input bg-background text-foreground focus-visible:outline-ring w-full rounded-lg border p-3 font-mono text-xs leading-relaxed focus-visible:outline-2"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="manual-notes-input"
                className="text-muted-foreground text-xs font-semibold uppercase"
              >
                Additional Manual Notes / Transcription
              </label>
              <textarea
                id="manual-notes-input"
                rows={5}
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Paste clean text from an unlocked PDF, transcribe blurry handwriting, or add clarifications…"
                className="border-input bg-background text-foreground focus-visible:outline-ring w-full rounded-lg border p-3 text-sm leading-relaxed focus-visible:outline-2"
              />
            </div>
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={savingManual}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="secondary"
              isLoading={savingManual}
              onClick={() => void handleSaveManualEdit(false)}
            >
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              Save Notes
            </Button>
            <Button
              type="button"
              isLoading={savingManual}
              onClick={() => void handleSaveManualEdit(true)}
            >
              Save &amp; Re-analyze
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
