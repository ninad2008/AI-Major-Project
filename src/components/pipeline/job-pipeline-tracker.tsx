"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSearch,
  Loader2,
  RotateCcw,
  ScanEye,
  Sparkles,
  FileText,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  isTerminalJobStatus,
  JOB_STATUS_LABELS,
  type JobStatusValue,
  type JobStepKeyValue,
  type ParseStepOutput,
  type ProcessingJobSnapshot,
} from "@/lib/pipeline/types";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QualityBadge } from "@/components/workspace/quality-badge";

const STAGE_SEQUENCE: { key: JobStatusValue; label: string }[] = [
  { key: "QUEUED", label: "Queued" },
  { key: "PARSING", label: "Parsing" },
  { key: "ANALYZING", label: "Analyzing" },
  { key: "EXTRACTING", label: "Extracting" },
  { key: "DONE", label: "Done" },
];

function stageIndex(status: JobStatusValue): number {
  if (status === "FAILED") return 4;
  return STAGE_SEQUENCE.findIndex((s) => s.key === status);
}

export function JobPipelineTracker({
  initialJob,
  compact = false,
  showOpenDocumentLink = false,
}: {
  initialJob: ProcessingJobSnapshot;
  compact?: boolean;
  showOpenDocumentLink?: boolean;
}) {
  const [job, setJob] = React.useState<ProcessingJobSnapshot>(initialJob);
  const [retryingStep, setRetryingStep] = React.useState<JobStepKeyValue | null>(null);
  const [streamVersion, setStreamVersion] = React.useState(0);

  const isTerminal = isTerminalJobStatus(job.status);

  React.useEffect(() => {
    if (isTerminal) return;

    let cancelled = false;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let eventSource: EventSource | null = null;

    const startPollingFallback = () => {
      if (pollInterval || cancelled) return;
      pollInterval = setInterval(async () => {
        if (cancelled) return;
        try {
          const res = await fetch(`/api/jobs/${job.id}`, { cache: "no-store" });
          const body = await res.json();
          if (!cancelled && res.ok && body?.data) {
            const next = body.data as ProcessingJobSnapshot;
            setJob(next);
            if (isTerminalJobStatus(next.status) && pollInterval) {
              clearInterval(pollInterval);
              pollInterval = null;
            }
          }
        } catch {
          // Retry next poll interval
        }
      }, 1500);
    };

    try {
      eventSource = new EventSource(`/api/jobs/${job.id}/stream`);

      const handleUpdate = (event: MessageEvent) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse(event.data) as ProcessingJobSnapshot;
          setJob(parsed);
          if (isTerminalJobStatus(parsed.status)) {
            eventSource?.close();
          }
        } catch {
          // Ignore malformed event
        }
      };

      eventSource.addEventListener("status", handleUpdate);
      eventSource.addEventListener("complete", handleUpdate);
      eventSource.onerror = () => {
        eventSource?.close();
        startPollingFallback();
      };
    } catch {
      startPollingFallback();
    }

    return () => {
      cancelled = true;
      eventSource?.close();
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [job.id, isTerminal, streamVersion]);

  const handleRetryStep = async (stepKey: JobStepKeyValue) => {
    setRetryingStep(stepKey);
    try {
      const response = await fetch(`/api/jobs/${job.id}/steps/${stepKey}/retry`, {
        method: "POST",
      });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Failed to retry step.");
      }
      setJob(body.data as ProcessingJobSnapshot);
      setStreamVersion((v) => v + 1);
      toast.info(`Retrying ${stepKey.toLowerCase().replace(/_/g, " ")}…`);
    } catch (error) {
      toast.error("Retry failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setRetryingStep(null);
    }
  };

  const currentIdx = stageIndex(job.status);

  const parseStep = job.steps.find((s) => s.stepKey === "PARSE");
  const summaryStep = job.steps.find((s) => s.stepKey === "SUMMARISATION");
  const imageStep = job.steps.find((s) => s.stepKey === "IMAGE_UNDERSTANDING");
  const extractStep = job.steps.find((s) => s.stepKey === "INFORMATION_EXTRACTION");

  const parseOutput = parseStep?.output as ParseStepOutput | null;
  const summaryOutput =
    summaryStep?.status === "SUCCEEDED"
      ? (summaryStep.output as DocumentSummarisationOutput | null)
      : null;
  const imageOutput =
    imageStep?.status === "SUCCEEDED"
      ? (imageStep.output as ImageUnderstandingOutput | null)
      : null;
  const extractOutput =
    extractStep?.status === "SUCCEEDED"
      ? (extractStep.output as InformationExtractionOutput | null)
      : null;

  const hasAnyPromptResult = Boolean(summaryOutput || imageOutput || extractOutput);

  return (
    <div className="border-border bg-card space-y-4 rounded-xl border p-4" aria-live="polite">
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {job.status === "DONE" && !job.hasPartialFailure && (
            <Badge variant="verified">
              <CheckCircle2 aria-hidden="true" />
              {JOB_STATUS_LABELS[job.status]}
            </Badge>
          )}
          {job.status === "DONE" && job.hasPartialFailure && (
            <Badge variant="warning">
              <AlertTriangle aria-hidden="true" />
              Done (Partial Failure)
            </Badge>
          )}
          {job.status === "FAILED" && (
            <Badge variant="destructive">
              <AlertCircle aria-hidden="true" />
              {JOB_STATUS_LABELS[job.status]}
            </Badge>
          )}
          {!isTerminal && (
            <Badge variant="subtle">
              <Loader2 className="animate-spin" aria-hidden="true" />
              {JOB_STATUS_LABELS[job.status]}…
            </Badge>
          )}

          {job.routePath && (
            <Badge variant={job.routePath === "vision" ? "warning" : "secondary"}>
              {job.routePath === "vision" ? (
                <>
                  <ScanEye aria-hidden="true" />
                  Vision / OCR Path
                </>
              ) : (
                <>
                  <FileText aria-hidden="true" />
                  Text Path
                </>
              )}
            </Badge>
          )}

          {job.document.qualityRating && <QualityBadge rating={job.document.qualityRating} />}

          {parseOutput && (
            <Badge variant="outline" className="font-mono text-[11px]">
              {parseOutput.pageCount} {job.document.type === "PPTX" ? "slides" : "pages"} ·{" "}
              {parseOutput.wordCount} words
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {showOpenDocumentLink && (
            <Button asChild size="sm" variant="subtle">
              <Link href={`/documents/${job.documentId}`}>
                <FileSearch className="size-3.5" aria-hidden="true" />
                Inspect Results
              </Link>
            </Button>
          )}
          <Button asChild size="sm" variant="outline">
            <Link
              href={`/api/documents/${job.documentId}/file`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Source
            </Link>
          </Button>
        </div>
      </div>

      {/* Live Pipeline Stage Stepper */}
      <ol aria-label="Pipeline stage progress" className="grid grid-cols-5 gap-1.5">
        {STAGE_SEQUENCE.map((stage, idx) => {
          const isFailedEnd = job.status === "FAILED" && idx === 4;
          const isCompleted =
            !isFailedEnd && (idx < currentIdx || (job.status === "DONE" && idx === 4));
          const isActive = !isTerminal && idx === currentIdx;

          return (
            <li key={stage.key} className="space-y-1">
              <div
                className={cn(
                  "h-1.5 w-full rounded-full transition-colors",
                  isFailedEnd
                    ? "bg-destructive"
                    : isCompleted
                      ? job.hasPartialFailure && idx === 4
                        ? "bg-warning"
                        : "bg-verified"
                      : isActive
                        ? "bg-primary animate-pulse"
                        : "bg-muted"
                )}
              />
              <span
                className={cn(
                  "block truncate text-[11px] font-medium",
                  isFailedEnd
                    ? "text-destructive"
                    : isActive
                      ? "text-primary"
                      : isCompleted
                        ? "text-foreground"
                        : "text-muted-foreground"
                )}
              >
                {isFailedEnd ? "Failed" : stage.label}
              </span>
            </li>
          );
        })}
      </ol>

      {job.routeReason && (
        <p className="text-muted-foreground text-xs">
          <span className="text-foreground font-medium">Routing:</span> {job.routeReason}
        </p>
      )}

      {job.document.diagnostics.length > 0 && (
        <div
          role="alert"
          className="border-warning/35 bg-warning-subtle/50 space-y-1.5 rounded-lg border px-3 py-2.5 text-xs"
        >
          {job.document.diagnostics.map((diag, idx) => (
            <div key={`${diag.code}-${idx}`}>
              <p className="text-foreground font-semibold">{diag.title}</p>
              <p className="text-muted-foreground">{diag.explanation}</p>
            </div>
          ))}
        </div>
      )}

      {job.errorMessage && (
        <div
          role="alert"
          className={cn(
            "rounded-lg border px-3 py-2 text-xs leading-relaxed",
            job.hasPartialFailure
              ? "border-warning/30 bg-warning-subtle/60 text-warning-subtle-foreground"
              : "border-destructive/25 bg-destructive-subtle/60 text-destructive-subtle-foreground"
          )}
        >
          {job.errorMessage}
        </div>
      )}

      {/* Per-Step Status & Retry Controls */}
      <div className="divide-border/70 border-border bg-muted/25 divide-y rounded-lg border">
        {job.steps.map((step) => {
          const canRetry =
            step.status === "FAILED" ||
            (isTerminal && (step.status === "SUCCEEDED" || step.status === "PENDING"));

          return (
            <div
              key={step.id}
              className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  {step.status === "SUCCEEDED" && (
                    <CheckCircle2 className="text-verified size-4 shrink-0" aria-hidden="true" />
                  )}
                  {step.status === "RUNNING" && (
                    <Loader2
                      className="text-primary size-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  {step.status === "PENDING" && (
                    <Clock className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                  )}
                  {step.status === "FAILED" && (
                    <AlertCircle className="text-destructive size-4 shrink-0" aria-hidden="true" />
                  )}

                  <span className="text-foreground text-sm font-medium">{step.label}</span>

                  {step.promptVersion && <Badge variant="citation">v{step.promptVersion}</Badge>}
                  {step.routePath && step.stepKey !== "PARSE" && (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {step.routePath}
                    </Badge>
                  )}
                </div>

                {step.errorMessage && (
                  <p className="text-destructive pl-6 text-xs">{step.errorMessage}</p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                {step.latencyMs !== null && (
                  <span className="text-muted-foreground font-mono text-[11px]">
                    {step.latencyMs}ms
                    {step.totalTokens ? ` · ${step.totalTokens} tok` : ""}
                  </span>
                )}
                {canRetry && (
                  <Button
                    type="button"
                    size="sm"
                    variant={step.status === "FAILED" ? "outline" : "ghost"}
                    isLoading={retryingStep === step.stepKey}
                    disabled={retryingStep !== null || (!isTerminal && step.status !== "FAILED")}
                    onClick={() => void handleRetryStep(step.stepKey)}
                    className="h-7 px-2.5 text-xs"
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    {step.status === "FAILED" ? "Retry Step" : "Re-run"}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Saved Results Inspector (works even under partial failure!) */}
      {hasAnyPromptResult && !compact && (
        <div className="pt-2">
          <Tabs defaultValue={summaryOutput ? "summary" : extractOutput ? "extraction" : "image"}>
            <TabsList aria-label="Saved pipeline outputs">
              <TabsTrigger value="summary" disabled={!summaryOutput}>
                <Sparkles className="size-3.5" aria-hidden="true" />
                Summarisation
              </TabsTrigger>
              <TabsTrigger value="image" disabled={!imageOutput}>
                <ScanEye className="size-3.5" aria-hidden="true" />
                Image Understanding
              </TabsTrigger>
              <TabsTrigger value="extraction" disabled={!extractOutput}>
                <FileSearch className="size-3.5" aria-hidden="true" />
                Information Extraction
              </TabsTrigger>
            </TabsList>

            {summaryOutput && (
              <TabsContent
                value="summary"
                className="border-border bg-background/60 space-y-4 rounded-xl border p-5"
              >
                <div className="space-y-1.5">
                  <h3 className="type-h3">Short Summary</h3>
                  <p className="type-body text-foreground">{summaryOutput.shortSummary}</p>
                </div>

                <div className="border-border/70 space-y-1.5 border-t pt-4">
                  <h3 className="type-h3">Detailed Summary</h3>
                  <p className="type-body text-muted-foreground whitespace-pre-line">
                    {summaryOutput.detailedSummary}
                  </p>
                </div>

                <div className="border-primary/20 bg-primary-subtle/35 space-y-2 rounded-lg border p-4">
                  <h3 className="type-h3 text-primary-subtle-foreground">
                    Explain Like I&apos;m a First-Year Student
                  </h3>
                  <p className="type-body text-foreground">
                    {summaryOutput.firstYearExplanation.overview}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    <strong className="text-foreground">Analogy:</strong>{" "}
                    {summaryOutput.firstYearExplanation.analogy}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    <strong className="text-foreground">Why it matters:</strong>{" "}
                    {summaryOutput.firstYearExplanation.whyItMatters}
                  </p>
                </div>

                {summaryOutput.keyPoints.length > 0 && (
                  <div className="border-border/70 space-y-2 border-t pt-4">
                    <h3 className="type-h3">Key Points ({summaryOutput.keyPoints.length})</h3>
                    <ul className="space-y-2.5">
                      {summaryOutput.keyPoints.map((kp, i) => (
                        <li
                          key={`${kp.title}-${i}`}
                          className="border-border bg-card rounded-lg border p-3.5 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-foreground font-semibold">{kp.title}</span>
                            <Badge variant="citation">
                              {kp.sourceReference.location} · {Math.round(kp.confidence * 100)}%
                            </Badge>
                          </div>
                          <p className="text-muted-foreground mt-1">{kp.detail}</p>
                          <p className="bg-muted/60 text-muted-foreground mt-2 rounded px-2.5 py-1.5 font-serif text-xs">
                            &ldquo;{kp.sourceReference.quote}&rdquo;
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </TabsContent>
            )}

            {imageOutput && (
              <TabsContent
                value="image"
                className="border-border bg-background/60 space-y-4 rounded-xl border p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="type-h3">Visual Description</h3>
                  <Badge
                    variant={
                      imageOutput.overallLegibility === "HIGH"
                        ? "verified"
                        : imageOutput.overallLegibility === "MEDIUM"
                          ? "warning"
                          : "destructive"
                    }
                  >
                    Legibility: {imageOutput.overallLegibility}
                  </Badge>
                </div>
                <p className="type-body text-muted-foreground">{imageOutput.imageDescription}</p>

                {imageOutput.transcribedText.length > 0 && (
                  <div className="border-border/70 space-y-2 border-t pt-4">
                    <h4 className="text-sm font-semibold">Transcribed Text</h4>
                    <div className="space-y-2">
                      {imageOutput.transcribedText.map((item, idx) => (
                        <div
                          key={`${item.region}-${idx}`}
                          className="border-border bg-card rounded-lg border p-3 text-sm"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-primary font-mono text-xs">{item.region}</span>
                            <Badge variant={item.legibility === "clear" ? "verified" : "warning"}>
                              {item.legibility} ({Math.round(item.confidence * 100)}%)
                            </Badge>
                          </div>
                          <p className="text-foreground mt-1 whitespace-pre-wrap">{item.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {imageOutput.visualInterpretations.length > 0 && (
                  <div className="border-border/70 space-y-2 border-t pt-4">
                    <h4 className="text-sm font-semibold">Diagrams, Charts &amp; Tables</h4>
                    {imageOutput.visualInterpretations.map((vis, idx) => (
                      <div
                        key={`${vis.title}-${idx}`}
                        className="border-border bg-card rounded-lg border p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">{vis.title}</span>
                          <Badge variant="citation">
                            {vis.elementType} · {vis.sourceRegion}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground mt-1">{vis.interpretation}</p>
                      </div>
                    ))}
                  </div>
                )}

                {imageOutput.uncertainties.length > 0 && (
                  <div className="border-warning/30 bg-warning-subtle/40 space-y-2 rounded-lg border p-4">
                    <h4 className="text-warning-subtle-foreground text-sm font-semibold">
                      Uncertainties Flagged by Vision Model
                    </h4>
                    <ul className="text-warning-subtle-foreground space-y-1.5 text-xs">
                      {imageOutput.uncertainties.map((u, idx) => (
                        <li key={`${u.region}-${idx}`}>
                          <strong>[{u.region}]</strong> {u.issue} — {u.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </TabsContent>
            )}

            {extractOutput && (
              <TabsContent
                value="extraction"
                className="border-border bg-background/60 space-y-4 rounded-xl border p-5"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    {
                      title: "Dates",
                      items: extractOutput.dates.map((d) => ({
                        head: d.dateText,
                        body: d.event,
                        ref: d.sourceReference.location,
                        conf: d.confidence,
                      })),
                    },
                    {
                      title: "Deadlines",
                      items: extractOutput.deadlines.map((d) => ({
                        head: `${d.deliverable} — ${d.dueDate}`,
                        body: d.weightOrPenalty,
                        ref: d.sourceReference.location,
                        conf: d.confidence,
                      })),
                    },
                    {
                      title: "Names & People",
                      items: extractOutput.names.map((n) => ({
                        head: n.name,
                        body: n.roleOrContext,
                        ref: n.sourceReference.location,
                        conf: n.confidence,
                      })),
                    },
                    {
                      title: "Definitions",
                      items: extractOutput.definitions.map((d) => ({
                        head: d.term,
                        body: d.definition,
                        ref: d.sourceReference.location,
                        conf: d.confidence,
                      })),
                    },
                    {
                      title: "Formulas",
                      items: extractOutput.formulas.map((f) => ({
                        head: `${f.name}: ${f.expression}`,
                        body: f.variables,
                        ref: f.sourceReference.location,
                        conf: f.confidence,
                      })),
                    },
                    {
                      title: "Grading Criteria",
                      items: extractOutput.gradingCriteria.map((g) => ({
                        head: `${g.component} (${g.weight})`,
                        body: g.description,
                        ref: g.sourceReference.location,
                        conf: g.confidence,
                      })),
                    },
                    {
                      title: "Action Items",
                      items: extractOutput.actionItems.map((a) => ({
                        head: a.action,
                        body: `${a.ownerOrAudience} · Due: ${a.dueReference}`,
                        ref: a.sourceReference.location,
                        conf: a.confidence,
                      })),
                    },
                  ].map((group) => (
                    <div
                      key={group.title}
                      className="border-border bg-card space-y-2 rounded-lg border p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold">{group.title}</h4>
                        <Badge variant="secondary">{group.items.length}</Badge>
                      </div>
                      {group.items.length === 0 ? (
                        <p className="text-muted-foreground text-xs italic">not found</p>
                      ) : (
                        <ul className="space-y-2 text-xs">
                          {group.items.map((item, idx) => (
                            <li
                              key={`${item.head}-${idx}`}
                              className="border-border/60 border-t pt-2 first:border-t-0 first:pt-0"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-foreground font-medium">{item.head}</span>
                                <Badge variant="citation" className="shrink-0">
                                  {item.ref} · {Math.round(item.conf * 100)}%
                                </Badge>
                              </div>
                              <p className="text-muted-foreground mt-0.5">{item.body}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </TabsContent>
            )}
          </Tabs>
        </div>
      )}
    </div>
  );
}
