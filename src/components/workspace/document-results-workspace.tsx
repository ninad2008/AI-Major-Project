"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileSearch,
  FileText,
  GraduationCap,
  ListChecks,
  Loader2,
  Quote,
  RotateCcw,
  ScanEye,
  Sparkles,
  Table2,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatFileSize } from "@/lib/upload-validation";
import {
  isTerminalJobStatus,
  JOB_STATUS_LABELS,
  type JobStepKeyValue,
  type ProcessingJobSnapshot,
} from "@/lib/pipeline/types";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import type { ReadingLevel, ReadingLevelExplanation } from "@/lib/prompts/reading-level";
import type { DocumentDiagnostic, DocumentQualityRating } from "@/lib/document-quality";
import {
  computeVerificationSummary,
  makeExtractedItemKey,
  makeKeyPointItemKey,
  scoreToConfidenceTier,
  VERIFICATION_STATUS_LABELS,
  type ItemVerificationStatus,
  type VerifiableItemEntry,
} from "@/lib/verification";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/layout/empty-state";
import { ErrorState } from "@/components/layout/error-state";
import { SourceViewer } from "@/components/viewer/source-viewer";
import {
  extractUnitNumberFromLocation,
  type ActiveSourceReference,
  type SourceUnitView,
  type ViewerDocumentInfo,
} from "@/components/viewer/types";
import { InsightTabSkeleton } from "@/components/workspace/results-skeletons";
import { ExplanationTab } from "@/components/workspace/explanation-tab";
import { ExtractedInfoTable } from "@/components/workspace/extracted-info-table";
import { ConfidenceBadge } from "@/components/workspace/confidence-badge";
import { VerificationControl } from "@/components/workspace/verification-control";
import { VerificationSummaryPanel } from "@/components/workspace/verification-summary-panel";
import { QualityBadge } from "@/components/workspace/quality-badge";
import { DocumentDiagnosticsCard } from "@/components/workspace/document-diagnostics-card";
import { JobPipelineTracker } from "@/components/pipeline/job-pipeline-tracker";

export interface DocumentResultsWorkspaceProps {
  document: ViewerDocumentInfo & {
    sizeBytes: number;
    qualityRating: DocumentQualityRating | null;
    diagnostics: DocumentDiagnostic[];
    manualNotes: string | null;
    collection: { id: string; name: string; color: string } | null;
  };
  units: SourceUnitView[];
  initialJob: ProcessingJobSnapshot | null;
  initialExplanationsByLevel: Partial<Record<ReadingLevel, ReadingLevelExplanation>>;
  initialVerifications: Record<string, ItemVerificationStatus>;
}

export function DocumentResultsWorkspace({
  document,
  units,
  initialJob,
  initialExplanationsByLevel,
  initialVerifications,
}: DocumentResultsWorkspaceProps) {
  const searchParams = useSearchParams();
  const requestedTabParam = searchParams.get("tab") ?? "";
  const urlTab =
    requestedTabParam === "summary" ||
    requestedTabParam === "key-points" ||
    requestedTabParam === "explanation" ||
    requestedTabParam === "extracted" ||
    requestedTabParam === "images"
      ? requestedTabParam
      : "summary";
  const [job, setJob] = React.useState<ProcessingJobSnapshot | null>(initialJob);
  const [tabOverride, setTabOverride] = React.useState<{
    forParam: string;
    tab: string;
  } | null>(null);
  const activeTab =
    tabOverride && tabOverride.forParam === requestedTabParam ? tabOverride.tab : urlTab;
  const setActiveTab = React.useCallback(
    (nextTab: string) => {
      setTabOverride({ forParam: requestedTabParam, tab: nextTab });
    },
    [requestedTabParam]
  );
  const [activeRef, setActiveRef] = React.useState<ActiveSourceReference | null>(null);
  const [mobilePane, setMobilePane] = React.useState<"insights" | "source">("insights");
  const [verifications, setVerifications] =
    React.useState<Record<string, ItemVerificationStatus>>(initialVerifications);
  const [savingKeys, setSavingKeys] = React.useState<Set<string>>(() => new Set());
  const [showPipelinePanel, setShowPipelinePanel] = React.useState<boolean>(
    Boolean(
      initialJob &&
      (!isTerminalJobStatus(initialJob.status) ||
        initialJob.hasPartialFailure ||
        initialJob.status === "FAILED")
    )
  );
  const [retryingStep, setRetryingStep] = React.useState<JobStepKeyValue | null>(null);
  const [streamVersion, setStreamVersion] = React.useState(0);

  const isJobRunning = Boolean(job && !isTerminalJobStatus(job.status));

  // Subscribe to SSE stream while job is active (with automatic polling fallback)
  React.useEffect(() => {
    if (!job || isTerminalJobStatus(job.status)) return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let eventSource: EventSource | null = null;

    const startPolling = () => {
      if (pollTimer || cancelled) return;
      pollTimer = setInterval(async () => {
        if (cancelled) return;
        try {
          const res = await fetch(`/api/jobs/${job.id}`, { cache: "no-store" });
          const body = await res.json();
          if (!cancelled && res.ok && body?.data) {
            const next = body.data as ProcessingJobSnapshot;
            setJob(next);
            if (isTerminalJobStatus(next.status) && pollTimer) {
              clearInterval(pollTimer);
              pollTimer = null;
            }
          }
        } catch {
          // Retry next interval
        }
      }, 1500);
    };

    try {
      eventSource = new EventSource(`/api/jobs/${job.id}/stream`);
      const handleEvent = (event: MessageEvent) => {
        if (cancelled) return;
        try {
          const next = JSON.parse(event.data) as ProcessingJobSnapshot;
          setJob(next);
          if (isTerminalJobStatus(next.status)) {
            eventSource?.close();
          }
        } catch {
          // Ignore malformed frame
        }
      };

      eventSource.addEventListener("status", handleEvent);
      eventSource.addEventListener("complete", handleEvent);
      eventSource.onerror = () => {
        eventSource?.close();
        startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      cancelled = true;
      eventSource?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [job, streamVersion]);

  const handleSelectSource = React.useCallback(
    (ref: ActiveSourceReference, targetTab?: "key-points" | "extracted") => {
      setActiveRef({ ...ref });
      if (targetTab) {
        setActiveTab(targetTab);
      }
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setMobilePane("source");
      }
      toast.info(`Highlighted ${ref.location}`, {
        description:
          ref.quote && ref.quote !== "not found"
            ? ref.quote.slice(0, 90) + (ref.quote.length > 90 ? "…" : "")
            : undefined,
      });
    },
    [setActiveTab]
  );

  const handleSetVerificationStatus = React.useCallback(
    async (item: VerifiableItemEntry, nextStatus: ItemVerificationStatus) => {
      const previous = verifications[item.itemKey] ?? "UNREVIEWED";
      setVerifications((prev) => ({ ...prev, [item.itemKey]: nextStatus }));
      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.add(item.itemKey);
        return next;
      });

      try {
        const response = await fetch(`/api/documents/${document.id}/verifications`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemKey: item.itemKey,
            status: nextStatus,
            location: item.location,
            region: item.region,
            quote: item.quote,
            confidenceScore: item.confidenceScore,
          }),
        });
        const body = await response.json();
        if (!response.ok || !body?.data) {
          throw new Error(body?.error?.message ?? "Could not save verification status.");
        }

        toast.success(
          nextStatus === "UNREVIEWED"
            ? "Verification status cleared"
            : `Marked as ${VERIFICATION_STATUS_LABELS[nextStatus]}`,
          { description: item.title.slice(0, 80) }
        );
      } catch (err) {
        setVerifications((prev) => ({ ...prev, [item.itemKey]: previous }));
        toast.error("Failed to save verification status", {
          description: err instanceof Error ? err.message : "Please try again.",
        });
      } finally {
        setSavingKeys((prev) => {
          const next = new Set(prev);
          next.delete(item.itemKey);
          return next;
        });
      }
    },
    [document.id, verifications]
  );

  const handleRetryStep = async (stepKey: JobStepKeyValue) => {
    if (!job) return;
    setRetryingStep(stepKey);
    try {
      const res = await fetch(`/api/jobs/${job.id}/steps/${stepKey}/retry`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Could not retry step.");
      }
      setJob(body.data as ProcessingJobSnapshot);
      setStreamVersion((v) => v + 1);
      toast.info(`Retrying ${stepKey.toLowerCase().replace(/_/g, " ")}…`);
    } catch (err) {
      toast.error("Retry failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setRetryingStep(null);
    }
  };

  const summaryStep = job?.steps.find((s) => s.stepKey === "SUMMARISATION") ?? null;
  const imageStep = job?.steps.find((s) => s.stepKey === "IMAGE_UNDERSTANDING") ?? null;
  const extractStep = job?.steps.find((s) => s.stepKey === "INFORMATION_EXTRACTION") ?? null;

  const summaryData =
    summaryStep?.status === "SUCCEEDED"
      ? (summaryStep.output as DocumentSummarisationOutput | null)
      : null;
  const imageData =
    imageStep?.status === "SUCCEEDED"
      ? (imageStep.output as ImageUnderstandingOutput | null)
      : null;
  const extractData =
    extractStep?.status === "SUCCEEDED"
      ? (extractStep.output as InformationExtractionOutput | null)
      : null;

  // Unified verifiable items across Key Points & all 7 Extracted Info categories
  const allVerifiableItems = React.useMemo<VerifiableItemEntry[]>(() => {
    const entries: VerifiableItemEntry[] = [];

    if (summaryData?.keyPoints) {
      summaryData.keyPoints.forEach((kp, idx) => {
        const itemKey = makeKeyPointItemKey(idx);
        entries.push({
          itemKey,
          sourceTab: "key-points",
          categoryLabel: "Key Point",
          title: kp.title,
          detail: kp.detail,
          location: kp.sourceReference.location,
          region: kp.sourceReference.region,
          quote: kp.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(kp.sourceReference.location),
          confidenceScore: kp.confidence,
          confidenceTier: scoreToConfidenceTier(kp.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });
    }

    if (extractData) {
      extractData.dates.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("dates", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Date",
          title: `${item.dateText} — ${item.event}`,
          detail: item.event,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });

      extractData.deadlines.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("deadlines", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Deadline",
          title: `${item.deliverable} (${item.dueDate})`,
          detail: item.weightOrPenalty,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });

      extractData.names.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("names", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Name",
          title: item.name,
          detail: item.roleOrContext,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });

      extractData.definitions.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("definitions", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Definition",
          title: item.term,
          detail: item.definition,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });

      extractData.formulas.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("formulas", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Formula",
          title: `${item.name}: ${item.expression}`,
          detail: item.variables,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });

      extractData.gradingCriteria.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("gradingCriteria", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Grading",
          title: `${item.component} (${item.weight})`,
          detail: item.description,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });

      extractData.actionItems.forEach((item, idx) => {
        const itemKey = makeExtractedItemKey("actionItems", idx);
        entries.push({
          itemKey,
          sourceTab: "extracted",
          categoryLabel: "Action Item",
          title: item.action,
          detail: item.dueReference,
          location: item.sourceReference.location,
          region: item.sourceReference.region,
          quote: item.sourceReference.quote,
          pageNumber: extractUnitNumberFromLocation(item.sourceReference.location),
          confidenceScore: item.confidence,
          confidenceTier: scoreToConfidenceTier(item.confidence),
          status: verifications[itemKey] ?? "UNREVIEWED",
        });
      });
    }

    return entries;
  }, [summaryData, extractData, verifications]);

  const verificationSummary = React.useMemo(
    () => computeVerificationSummary(allVerifiableItems),
    [allVerifiableItems]
  );

  // Seed Simple reading level from Summarisation's firstYearExplanation if not yet cached
  const hydratedExplanations = React.useMemo(() => {
    const map: Partial<Record<ReadingLevel, ReadingLevelExplanation>> = {
      ...initialExplanationsByLevel,
    };
    if (!map.simple && summaryData?.firstYearExplanation) {
      map.simple = {
        level: "simple",
        overview: summaryData.firstYearExplanation.overview,
        analogy: summaryData.firstYearExplanation.analogy,
        whyItMatters: summaryData.firstYearExplanation.whyItMatters,
        prerequisiteTerms: summaryData.firstYearExplanation.prerequisiteTerms,
        studyTips: [],
      };
    }
    return map;
  }, [initialExplanationsByLevel, summaryData]);

  const keyPointsMarkdown = React.useMemo(() => {
    if (!summaryData?.keyPoints.length) return "";
    return summaryData.keyPoints
      .map(
        (kp, i) =>
          `${i + 1}. **${kp.title}** (${kp.sourceReference.location}, ${Math.round(kp.confidence * 100)}%)\n   ${kp.detail}\n   > "${kp.sourceReference.quote}"`
      )
      .join("\n\n");
  }, [summaryData]);

  const imageInsightsCopyText = React.useMemo(() => {
    if (!imageData) return "";
    return [
      `# Image Insights (${imageData.overallLegibility} Legibility)`,
      "",
      imageData.imageDescription,
      "",
      "## Transcribed Text",
      ...imageData.transcribedText.map((t) => `- [${t.region}] (${t.legibility}): ${t.text}`),
      ...(imageData.visualInterpretations.length > 0
        ? [
            "",
            "## Visual Interpretations",
            ...imageData.visualInterpretations.map(
              (v) => `- ${v.title} (${v.elementType}, ${v.sourceRegion}): ${v.interpretation}`
            ),
          ]
        : []),
      ...(imageData.uncertainties.length > 0
        ? [
            "",
            "## Uncertainties",
            ...imageData.uncertainties.map((u) => `- [${u.region}] ${u.issue}: ${u.reason}`),
          ]
        : []),
    ].join("\n");
  }, [imageData]);

  return (
    <div className="space-y-5">
      {/* Top Workspace Header */}
      <header className="border-border flex flex-col gap-3 border-b pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="-ml-2 h-8 px-2.5">
              <Link href="/library">
                <ArrowLeft className="size-4" aria-hidden="true" />
                Library
              </Link>
            </Button>
            <span className="text-muted-foreground">/</span>
            <Badge variant="outline" className="font-mono text-[11px]">
              {document.type}
            </Badge>
            <QualityBadge rating={job?.document.qualityRating ?? document.qualityRating} />
            {document.collection && <Badge variant="subtle">{document.collection.name}</Badge>}
          </div>

          {job && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowPipelinePanel((prev) => !prev)}
                aria-expanded={showPipelinePanel}
                className="h-8 gap-1.5 text-xs"
              >
                {isJobRunning ? (
                  <Loader2 className="text-primary size-3.5 animate-spin" aria-hidden="true" />
                ) : job.status === "FAILED" ? (
                  <AlertCircle className="text-destructive size-3.5" aria-hidden="true" />
                ) : job.hasPartialFailure ? (
                  <AlertTriangle className="text-warning size-3.5" aria-hidden="true" />
                ) : (
                  <Activity className="text-verified size-3.5" aria-hidden="true" />
                )}
                <span>
                  Pipeline: {job.hasPartialFailure ? "Partial" : JOB_STATUS_LABELS[job.status]}
                </span>
                {showPipelinePanel ? (
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                )}
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="type-h1 truncate">{document.title}</h1>
            <p className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs">
              <span className="truncate">{document.originalFilename}</span>
              <span>·</span>
              <span>{formatFileSize(document.sizeBytes)}</span>
              <span>·</span>
              <span>
                {document.pageCount}{" "}
                {document.type === "PPTX"
                  ? "slides"
                  : document.type === "DOCX"
                    ? "sections"
                    : "pages"}
              </span>
              {job?.routePath && (
                <>
                  <span>·</span>
                  <span className="capitalize">{job.routePath} path</span>
                </>
              )}
            </p>
          </div>

          {/* Mobile/Tablet Pane Switcher */}
          <div
            role="tablist"
            aria-label="Switch between original source and AI insights"
            className="border-border bg-muted inline-flex self-start rounded-lg border p-1 lg:hidden"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "insights"}
              onClick={() => setMobilePane("insights")}
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-all",
                mobilePane === "insights"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground"
              )}
            >
              AI Insights
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "source"}
              onClick={() => setMobilePane("source")}
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-all",
                mobilePane === "source"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground"
              )}
            >
              Original Source
            </button>
          </div>
        </div>
      </header>

      {/* Difficult-Input Warning Card with Re-upload / Vision Mode / Manual Edit */}
      <DocumentDiagnosticsCard
        documentId={document.id}
        qualityRating={job?.document.qualityRating ?? document.qualityRating}
        diagnostics={
          job && job.document.diagnostics.length > 0
            ? job.document.diagnostics
            : document.diagnostics
        }
        initialManualNotes={job?.document.manualNotes ?? document.manualNotes}
        units={units}
        onJobStarted={(newJob) => {
          setJob(newJob);
          setStreamVersion((v) => v + 1);
          setShowPipelinePanel(true);
        }}
      />

      {/* Collapsible Live Pipeline Status & Per-Step Retry Panel */}
      {job && showPipelinePanel && <JobPipelineTracker initialJob={job} compact />}

      {/* Main Split-Pane Workspace */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.18fr)]">
        {/* LEFT PANE: Original Document Viewer */}
        <section
          aria-label="Original document viewer"
          className={cn(
            "lg:sticky lg:top-20 lg:h-[calc(100vh-6.75rem)]",
            mobilePane === "source" ? "block" : "hidden lg:block"
          )}
        >
          <SourceViewer
            document={document}
            units={units}
            activeReference={activeRef}
            onClearReference={() => setActiveRef(null)}
          />
        </section>

        {/* RIGHT PANE: Verification Summary + 5 Academic Insight Tabs */}
        <section
          aria-label="AI study insights"
          className={cn(
            "min-w-0 space-y-4",
            mobilePane === "insights" ? "block" : "hidden lg:block"
          )}
        >
          <VerificationSummaryPanel
            summary={verificationSummary}
            savingKeys={savingKeys}
            onSelectSource={handleSelectSource}
            onSetStatus={(item, nextStatus) => void handleSetVerificationStatus(item, nextStatus)}
          />

          <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-4">
            <TabsList
              aria-label="Study insight sections"
              className="flex w-full flex-nowrap justify-start overflow-x-auto"
            >
              <TabsTrigger value="summary">
                <FileText className="size-3.5" aria-hidden="true" />
                Summary
              </TabsTrigger>
              <TabsTrigger value="key-points">
                <ListChecks className="size-3.5" aria-hidden="true" />
                Key Points
                {summaryData?.keyPoints.length ? (
                  <span className="bg-primary/15 py-0.2 text-primary ml-0.5 rounded-full px-1.5 font-mono text-[10px]">
                    {summaryData.keyPoints.length}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="explanation">
                <GraduationCap className="size-3.5" aria-hidden="true" />
                Simplified Explanation
              </TabsTrigger>
              <TabsTrigger value="extracted">
                <Table2 className="size-3.5" aria-hidden="true" />
                Extracted Info
              </TabsTrigger>
              <TabsTrigger value="image-insights">
                <ScanEye className="size-3.5" aria-hidden="true" />
                Image Insights
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: SUMMARY */}
            <TabsContent value="summary" className="space-y-4">
              {summaryStep &&
              (summaryStep.status === "PENDING" || summaryStep.status === "RUNNING") ? (
                <InsightTabSkeleton rows={3} />
              ) : summaryStep?.status === "FAILED" ? (
                <ErrorState
                  title="Document summarisation failed"
                  description={summaryStep.errorMessage ?? "The summary step could not complete."}
                  onRetry={() => void handleRetryStep("SUMMARISATION")}
                  retryLabel={
                    retryingStep === "SUMMARISATION" ? "Retrying…" : "Retry Summarisation"
                  }
                />
              ) : summaryData ? (
                <div className="space-y-4">
                  {/* Short Summary */}
                  <article className="border-primary/20 bg-primary-subtle/30 space-y-3 rounded-2xl border p-5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="subtle">
                          <Sparkles className="size-3" aria-hidden="true" />
                          Executive Brief
                        </Badge>
                        {summaryStep?.promptVersion && (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            v{summaryStep.promptVersion}
                          </Badge>
                        )}
                      </div>
                      <CopyButton
                        text={summaryData.shortSummary}
                        label="Copy Short Summary"
                        toastMessage="Short summary copied"
                      />
                    </div>
                    <p className="text-foreground font-serif text-base leading-relaxed sm:text-[1.0625rem]">
                      {summaryData.shortSummary}
                    </p>
                  </article>

                  {/* Detailed Summary */}
                  <article className="border-border bg-card space-y-3 rounded-2xl border p-5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-foreground font-serif text-lg font-semibold tracking-tight">
                        Detailed Academic Summary
                      </h2>
                      <CopyButton
                        text={`# ${document.title}\n\n## Short Summary\n${summaryData.shortSummary}\n\n## Detailed Summary\n${summaryData.detailedSummary}`}
                        label="Copy Full Summary"
                        toastMessage="Full summary copied"
                      />
                    </div>
                    <div className="type-body text-foreground/90 space-y-3 whitespace-pre-line">
                      {summaryData.detailedSummary}
                    </div>
                  </article>

                  {/* Missing / Unclear Coverage Callout */}
                  {summaryData.missingOrUnclearSections.length > 0 &&
                    !(
                      summaryData.missingOrUnclearSections.length === 1 &&
                      summaryData.missingOrUnclearSections[0].toLowerCase() === "not found"
                    ) && (
                      <div className="border-warning/30 bg-warning-subtle/40 text-warning-subtle-foreground rounded-xl border p-4 text-xs">
                        <p className="mb-1 flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="size-3.5" aria-hidden="true" />
                          Unclear or Missing Source Sections
                        </p>
                        <ul className="list-disc space-y-1 pl-5">
                          {summaryData.missingOrUnclearSections.map((note, idx) => (
                            <li key={idx}>{note}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>
              ) : (
                <EmptyState
                  compact
                  icon={<FileText className="size-5" />}
                  title="Summary not generated yet"
                  description="Run the Document Summarisation step to generate short and detailed summaries."
                  action={
                    job ? (
                      <Button
                        size="sm"
                        onClick={() => void handleRetryStep("SUMMARISATION")}
                        isLoading={retryingStep === "SUMMARISATION"}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Generate Summary
                      </Button>
                    ) : undefined
                  }
                />
              )}
            </TabsContent>

            {/* TAB 2: KEY POINTS */}
            <TabsContent value="key-points" className="space-y-4">
              {summaryStep &&
              (summaryStep.status === "PENDING" || summaryStep.status === "RUNNING") ? (
                <InsightTabSkeleton rows={4} />
              ) : summaryStep?.status === "FAILED" ? (
                <ErrorState
                  title="Key points unavailable"
                  description={summaryStep.errorMessage ?? "Summarisation step failed."}
                  onRetry={() => void handleRetryStep("SUMMARISATION")}
                  retryLabel="Retry Summarisation"
                />
              ) : summaryData && summaryData.keyPoints.length > 0 ? (
                <div className="space-y-3">
                  <div className="border-border bg-card flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3">
                    <div className="space-y-0.5">
                      <h2 className="text-foreground text-sm font-semibold">
                        Verified Key Takeaways ({summaryData.keyPoints.length})
                      </h2>
                      <p className="text-muted-foreground text-xs">
                        Click any source pill to jump directly to that page or slide on the left.
                      </p>
                    </div>
                    <CopyButton
                      text={keyPointsMarkdown}
                      label="Copy All Key Points"
                      toastMessage="All key points copied as Markdown"
                    />
                  </div>

                  <ol className="space-y-3">
                    {summaryData.keyPoints.map((point, idx) => {
                      const itemKey = makeKeyPointItemKey(idx);
                      const vStatus = verifications[itemKey] ?? "UNREVIEWED";
                      const confidenceTier = scoreToConfidenceTier(point.confidence);
                      const pageNumber = extractUnitNumberFromLocation(
                        point.sourceReference.location
                      );

                      const verifiableEntry: VerifiableItemEntry = {
                        itemKey,
                        sourceTab: "key-points",
                        categoryLabel: "Key Point",
                        title: point.title,
                        detail: point.detail,
                        location: point.sourceReference.location,
                        region: point.sourceReference.region,
                        quote: point.sourceReference.quote,
                        pageNumber,
                        confidenceScore: point.confidence,
                        confidenceTier,
                        status: vStatus,
                      };

                      const jumpToOrigin = () =>
                        handleSelectSource({
                          location: point.sourceReference.location,
                          region: point.sourceReference.region,
                          quote: point.sourceReference.quote,
                          pageNumber,
                        });

                      return (
                        <li
                          key={`${point.title}-${idx}`}
                          className={cn(
                            "bg-card space-y-3 rounded-2xl border p-5 shadow-2xs transition-colors",
                            vStatus === "VERIFIED"
                              ? "border-verified/35"
                              : vStatus === "INCORRECT"
                                ? "border-destructive/35 bg-destructive-subtle/15"
                                : "border-border hover:border-primary/35"
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <span className="bg-primary-subtle text-primary-subtle-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold">
                                {idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={jumpToOrigin}
                                className="text-foreground hover:text-primary cursor-pointer text-left font-serif text-base leading-snug font-semibold underline-offset-4 hover:underline"
                              >
                                {point.title}
                              </button>
                            </div>

                            <CopyButton
                              iconOnly
                              variant="ghost"
                              className="text-muted-foreground size-7 shrink-0"
                              text={`${point.title}\n${point.detail}\nSource: ${point.sourceReference.location} — "${point.sourceReference.quote}"`}
                              label={`Copy key point ${idx + 1}`}
                            />
                          </div>

                          <p className="type-body text-muted-foreground pl-9">{point.detail}</p>

                          <div className="border-border/70 bg-muted/35 ml-9 space-y-2.5 rounded-xl border p-3">
                            <p className="text-foreground/85 flex items-start gap-1.5 font-serif text-xs leading-relaxed">
                              <Quote
                                className="text-primary mt-0.5 size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>&ldquo;{point.sourceReference.quote}&rdquo;</span>
                            </p>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={jumpToOrigin}
                                className="border-primary/25 bg-primary-subtle text-primary-subtle-foreground hover:bg-primary/15 focus-visible:outline-ring inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline-2"
                              >
                                <FileSearch className="size-3" aria-hidden="true" />
                                Jump to {point.sourceReference.location}
                                {point.sourceReference.region &&
                                  point.sourceReference.region !== "not found" && (
                                    <span className="opacity-75">
                                      · {point.sourceReference.region}
                                    </span>
                                  )}
                              </button>

                              <ConfidenceBadge score={point.confidence} tier={confidenceTier} />
                            </div>

                            <div className="border-border/60 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                              <span className="text-muted-foreground text-[11px] font-medium">
                                Source check:
                              </span>
                              <VerificationControl
                                itemLabel={point.title}
                                status={vStatus}
                                saving={savingKeys.has(itemKey)}
                                onChange={(nextStatus) =>
                                  void handleSetVerificationStatus(verifiableEntry, nextStatus)
                                }
                              />
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : (
                <EmptyState
                  compact
                  icon={<ListChecks className="size-5" />}
                  title="No key points extracted yet"
                  description="Once Document Summarisation finishes, source-cited takeaways will appear here."
                />
              )}
            </TabsContent>

            {/* TAB 3: SIMPLIFIED EXPLANATION (WITH READING-LEVEL TOGGLE) */}
            <TabsContent value="explanation">
              {summaryStep &&
              (summaryStep.status === "PENDING" || summaryStep.status === "RUNNING") &&
              Object.keys(hydratedExplanations).length === 0 ? (
                <InsightTabSkeleton rows={3} />
              ) : (
                <ExplanationTab documentId={document.id} initialByLevel={hydratedExplanations} />
              )}
            </TabsContent>

            {/* TAB 4: EXTRACTED INFORMATION (GROUPED, FILTERABLE TABLE) */}
            <TabsContent value="extracted">
              {extractStep &&
              (extractStep.status === "PENDING" || extractStep.status === "RUNNING") ? (
                <InsightTabSkeleton rows={4} />
              ) : extractStep?.status === "FAILED" ? (
                <ErrorState
                  title="Information extraction failed"
                  description={
                    extractStep.errorMessage ?? "The structured information extraction step failed."
                  }
                  onRetry={() => void handleRetryStep("INFORMATION_EXTRACTION")}
                  retryLabel={
                    retryingStep === "INFORMATION_EXTRACTION" ? "Retrying…" : "Retry Extraction"
                  }
                />
              ) : extractData ? (
                <ExtractedInfoTable
                  data={extractData}
                  verifications={verifications}
                  savingKeys={savingKeys}
                  onSelectSource={handleSelectSource}
                  onSetStatus={(item, nextStatus) =>
                    void handleSetVerificationStatus(item, nextStatus)
                  }
                />
              ) : (
                <EmptyState
                  compact
                  icon={<Table2 className="size-5" />}
                  title="No structured extraction saved yet"
                  description="Run Information Extraction to pull dates, deadlines, formulas, definitions, grading criteria, and action items."
                  action={
                    job ? (
                      <Button
                        size="sm"
                        onClick={() => void handleRetryStep("INFORMATION_EXTRACTION")}
                        isLoading={retryingStep === "INFORMATION_EXTRACTION"}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Run Extraction
                      </Button>
                    ) : undefined
                  }
                />
              )}
            </TabsContent>

            {/* TAB 5: IMAGE INSIGHTS */}
            <TabsContent value="image-insights" className="space-y-4">
              {imageStep && (imageStep.status === "PENDING" || imageStep.status === "RUNNING") ? (
                <InsightTabSkeleton rows={3} />
              ) : imageStep?.status === "FAILED" ? (
                <ErrorState
                  title="Image understanding step failed"
                  description={
                    imageStep.errorMessage ?? "Could not analyze visual elements in this source."
                  }
                  onRetry={() => void handleRetryStep("IMAGE_UNDERSTANDING")}
                  retryLabel={
                    retryingStep === "IMAGE_UNDERSTANDING" ? "Retrying…" : "Retry Image Insights"
                  }
                />
              ) : imageData ? (
                <div className="space-y-4">
                  {/* Visual Overview */}
                  <article className="border-border bg-card space-y-3 rounded-2xl border p-5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-foreground font-serif text-lg font-semibold tracking-tight">
                          Visual Description
                        </h2>
                        <Badge
                          variant={
                            imageData.overallLegibility === "HIGH"
                              ? "verified"
                              : imageData.overallLegibility === "MEDIUM"
                                ? "warning"
                                : "destructive"
                          }
                        >
                          Legibility: {imageData.overallLegibility}
                        </Badge>
                      </div>
                      <CopyButton
                        text={imageInsightsCopyText}
                        label="Copy Insights"
                        toastMessage="Image insights copied"
                      />
                    </div>
                    <p className="type-body text-muted-foreground">{imageData.imageDescription}</p>
                  </article>

                  {/* Transcribed Visible Text */}
                  <article className="border-border bg-card space-y-3 rounded-2xl border p-5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-foreground text-sm font-semibold">
                        Transcribed Visible Text ({imageData.transcribedText.length})
                      </h3>
                      {imageData.transcribedText.length > 0 && (
                        <CopyButton
                          text={imageData.transcribedText
                            .map((t) => `[${t.region}]\n${t.text}`)
                            .join("\n\n")}
                          label="Copy Transcript"
                          variant="ghost"
                          toastMessage="Transcribed text copied"
                        />
                      )}
                    </div>

                    {imageData.transcribedText.length === 0 ? (
                      <p className="text-muted-foreground text-xs italic">
                        No visible text regions reported.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {imageData.transcribedText.map((block, idx) => (
                          <div
                            key={`${block.region}-${idx}`}
                            className="border-border/80 bg-muted/25 space-y-1.5 rounded-xl border p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectSource({
                                    location: block.region,
                                    region: block.region,
                                    quote: block.text,
                                    pageNumber: extractUnitNumberFromLocation(block.region),
                                  })
                                }
                                className="bg-primary-subtle text-primary-subtle-foreground hover:bg-primary/15 inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-medium"
                              >
                                {block.region}
                              </button>
                              <div className="flex items-center gap-1.5">
                                <Badge
                                  variant={block.legibility === "clear" ? "verified" : "warning"}
                                >
                                  {block.legibility} · {Math.round(block.confidence * 100)}%
                                </Badge>
                                <CopyButton
                                  iconOnly
                                  variant="ghost"
                                  className="text-muted-foreground size-6"
                                  text={block.text}
                                  label={`Copy text from ${block.region}`}
                                />
                              </div>
                            </div>
                            <p className="text-foreground text-sm leading-relaxed whitespace-pre-wrap">
                              {block.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>

                  {/* Diagrams, Charts & Tables */}
                  {imageData.visualInterpretations.length > 0 && (
                    <article className="border-border bg-card space-y-3 rounded-2xl border p-5 shadow-2xs">
                      <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
                        <BookOpen className="text-primary size-4" aria-hidden="true" />
                        Diagrams, Charts &amp; Tables ({imageData.visualInterpretations.length})
                      </h3>

                      <div className="space-y-3">
                        {imageData.visualInterpretations.map((vis, idx) => (
                          <div
                            key={`${vis.title}-${idx}`}
                            className="border-border/80 bg-muted/25 space-y-2.5 rounded-xl border p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-foreground font-semibold">{vis.title}</span>
                                <Badge variant="secondary" className="capitalize">
                                  {vis.elementType}
                                </Badge>
                              </div>
                              <Badge variant="citation">
                                {vis.sourceRegion} · {Math.round(vis.confidence * 100)}%
                              </Badge>
                            </div>

                            <p className="text-muted-foreground text-sm leading-relaxed">
                              {vis.interpretation}
                            </p>

                            {vis.extractedRows.length > 0 && (
                              <div className="border-border bg-card overflow-x-auto rounded-lg border">
                                <table className="w-full border-collapse text-left text-xs">
                                  <tbody>
                                    {vis.extractedRows.map((row, rIdx) => (
                                      <tr
                                        key={rIdx}
                                        className={cn(
                                          "border-border/60 border-b last:border-b-0",
                                          rIdx === 0 && "bg-muted/50 font-semibold"
                                        )}
                                      >
                                        {row.map((cell, cIdx) => (
                                          <td key={cIdx} className="px-3 py-2">
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </article>
                  )}

                  {/* Explicit Model Uncertainties */}
                  <article className="border-warning/30 bg-warning-subtle/40 space-y-2.5 rounded-2xl border p-5">
                    <h3 className="text-warning-subtle-foreground flex items-center gap-2 text-sm font-semibold">
                      <AlertTriangle className="size-4" aria-hidden="true" />
                      Model Uncertainties &amp; Ambiguities ({imageData.uncertainties.length})
                    </h3>
                    {imageData.uncertainties.length === 0 ? (
                      <p className="text-warning-subtle-foreground/90 text-xs">
                        No unreadable or ambiguous visual regions were flagged.
                      </p>
                    ) : (
                      <ul className="text-warning-subtle-foreground space-y-2 text-xs">
                        {imageData.uncertainties.map((u, idx) => (
                          <li
                            key={`${u.region}-${idx}`}
                            className="border-warning/20 bg-card/70 rounded-lg border p-3"
                          >
                            <p className="text-foreground font-semibold">
                              [{u.region}] {u.issue}
                            </p>
                            <p className="text-muted-foreground mt-0.5">{u.reason}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                </div>
              ) : (
                <EmptyState
                  compact
                  icon={<ScanEye className="size-5" />}
                  title="Image insights not generated yet"
                  description="Run Image Understanding to describe visual content, transcribe text, interpret diagrams/charts, and surface scan uncertainties."
                  action={
                    job ? (
                      <Button
                        size="sm"
                        onClick={() => void handleRetryStep("IMAGE_UNDERSTANDING")}
                        isLoading={retryingStep === "IMAGE_UNDERSTANDING"}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Run Image Insights
                      </Button>
                    ) : undefined
                  }
                />
              )}
            </TabsContent>
          </Tabs>
        </section>
      </div>
    </div>
  );
}
