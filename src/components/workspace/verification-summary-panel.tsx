"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSearch,
  ShieldCheck,
} from "lucide-react";

import {
  type ItemVerificationStatus,
  type VerifiableItemEntry,
  type VerificationSummaryStats,
} from "@/lib/verification";
import {
  extractUnitNumberFromLocation,
  type ActiveSourceReference,
} from "@/components/viewer/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfidenceBadge } from "@/components/workspace/confidence-badge";
import { VerificationControl } from "@/components/workspace/verification-control";

export function VerificationSummaryPanel({
  summary,
  savingKeys,
  onSelectSource,
  onSetStatus,
}: {
  summary: VerificationSummaryStats;
  savingKeys: Set<string>;
  onSelectSource: (ref: ActiveSourceReference, targetTab?: "key-points" | "extracted") => void;
  onSetStatus: (item: VerifiableItemEntry, nextStatus: ItemVerificationStatus) => void;
}) {
  const [queueExpanded, setQueueExpanded] = React.useState(true);

  if (summary.total === 0) {
    return null;
  }

  const verifiedPct = (summary.verified / summary.total) * 100;
  const needsReviewPct = (summary.needsReview / summary.total) * 100;
  const incorrectPct = (summary.incorrect / summary.total) * 100;

  const topPriority = summary.priorityQueue.slice(0, 4);
  const lowAndMediumQueueCount = summary.priorityQueue.filter(
    (item) => item.confidenceTier !== "HIGH" || item.status === "NEEDS_REVIEW"
  ).length;

  return (
    <section
      aria-labelledby="verification-summary-heading"
      className="border-border bg-card space-y-3 rounded-2xl border p-4 shadow-2xs"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="bg-primary-subtle text-primary-subtle-foreground flex size-8 shrink-0 items-center justify-center rounded-lg"
          >
            <ShieldCheck className="size-4" />
          </div>
          <div>
            <h2 id="verification-summary-heading" className="text-foreground text-sm font-semibold">
              Verification Summary
            </h2>
            <p className="text-muted-foreground text-xs">
              <strong className="text-foreground font-mono">{summary.verified}</strong> of{" "}
              <strong className="text-foreground font-mono">{summary.total}</strong> items verified
              ({summary.percentVerified}%)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="verified">{summary.verified} Verified</Badge>
          {summary.needsReview > 0 && (
            <Badge variant="warning">{summary.needsReview} Needs review</Badge>
          )}
          {summary.incorrect > 0 && (
            <Badge variant="destructive">{summary.incorrect} Incorrect</Badge>
          )}
          {summary.unreviewed > 0 && (
            <Badge variant="secondary">{summary.unreviewed} Unreviewed</Badge>
          )}
        </div>
      </div>

      {/* Multi-segment Verification Progress Bar */}
      <div
        role="progressbar"
        aria-label="Source verification progress"
        aria-valuemin={0}
        aria-valuemax={summary.total}
        aria-valuenow={summary.verified}
        className="bg-muted flex h-2 w-full overflow-hidden rounded-full"
      >
        {verifiedPct > 0 && (
          <div
            className="bg-verified h-full transition-all duration-300"
            style={{ width: `${verifiedPct}%` }}
          />
        )}
        {needsReviewPct > 0 && (
          <div
            className="bg-warning h-full transition-all duration-300"
            style={{ width: `${needsReviewPct}%` }}
          />
        )}
        {incorrectPct > 0 && (
          <div
            className="bg-destructive h-full transition-all duration-300"
            style={{ width: `${incorrectPct}%` }}
          />
        )}
      </div>

      {/* Priority Review Queue (Low-Confidence / Needs Review First) */}
      {topPriority.length > 0 ? (
        <div className="border-border/80 bg-muted/30 rounded-xl border">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <AlertTriangle className="text-warning size-3.5 shrink-0" aria-hidden="true" />
              <span className="text-foreground font-semibold">
                {lowAndMediumQueueCount > 0
                  ? `Review First (${lowAndMediumQueueCount} lower-confidence / flagged)`
                  : `Next to Verify (${summary.priorityQueue.length} remaining)`}
              </span>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground h-7 gap-1 px-2 text-xs"
              aria-expanded={queueExpanded}
              onClick={() => setQueueExpanded((prev) => !prev)}
            >
              <span>{queueExpanded ? "Hide" : "Show"}</span>
              {queueExpanded ? (
                <ChevronUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
            </Button>
          </div>

          {queueExpanded && (
            <ul className="divide-border/70 border-border/70 divide-y border-t">
              {topPriority.map((item) => (
                <li
                  key={item.itemKey}
                  className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ConfidenceBadge score={item.confidenceScore} tier={item.confidenceTier} />
                      <Badge variant="outline" className="text-[10px]">
                        {item.categoryLabel}
                      </Badge>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectSource(
                            {
                              location: item.location,
                              region: item.region,
                              quote: item.quote,
                              pageNumber:
                                item.pageNumber ?? extractUnitNumberFromLocation(item.location),
                            },
                            item.sourceTab
                          )
                        }
                        className="border-primary/25 bg-primary-subtle text-primary-subtle-foreground hover:bg-primary/15 inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium"
                      >
                        <FileSearch className="size-2.5" aria-hidden="true" />
                        {item.location}
                      </button>
                    </div>
                    <p className="text-foreground truncate text-xs font-medium">{item.title}</p>
                  </div>

                  <div className="shrink-0">
                    <VerificationControl
                      compact
                      itemLabel={item.title}
                      status={item.status}
                      saving={savingKeys.has(item.itemKey)}
                      onChange={(nextStatus) => onSetStatus(item, nextStatus)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="border-verified/25 bg-verified-subtle/40 text-verified-subtle-foreground flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>
            All extracted items and key points have been audited against the original source.
          </span>
        </div>
      )}
    </section>
  );
}
