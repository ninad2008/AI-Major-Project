"use client";

import * as React from "react";
import { BookOpen, GraduationCap, Lightbulb, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";

import {
  READING_LEVEL_DESCRIPTIONS,
  READING_LEVEL_LABELS,
  type ReadingLevel,
  type ReadingLevelExplanation,
} from "@/lib/prompts/reading-level";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { InsightTabSkeleton } from "@/components/workspace/results-skeletons";
import { ErrorState } from "@/components/layout/error-state";
import { cn } from "@/lib/utils";

const LEVELS: ReadingLevel[] = ["simple", "standard", "detailed"];

export function ExplanationTab({
  documentId,
  initialByLevel,
}: {
  documentId: string;
  initialByLevel: Partial<Record<ReadingLevel, ReadingLevelExplanation>>;
}) {
  const [selectedLevel, setSelectedLevel] = React.useState<ReadingLevel>("simple");
  const [explanations, setExplanations] =
    React.useState<Partial<Record<ReadingLevel, ReadingLevelExplanation>>>(initialByLevel);
  const [loadingLevel, setLoadingLevel] = React.useState<ReadingLevel | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const requestLevel = React.useCallback(
    async (level: ReadingLevel, forceRegenerate = false) => {
      setSelectedLevel(level);
      setError(null);

      if (!forceRegenerate && explanations[level]) {
        return;
      }

      setLoadingLevel(level);
      try {
        const response = await fetch(`/api/documents/${documentId}/explanation`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level, forceRegenerate }),
        });
        const body = await response.json();
        if (!response.ok || !body?.data?.explanation) {
          throw new Error(body?.error?.message ?? "Could not generate explanation.");
        }

        const next = body.data.explanation as ReadingLevelExplanation;
        setExplanations((prev) => ({ ...prev, [level]: next }));
        if (!body.data.cached) {
          toast.success(`Generated ${READING_LEVEL_LABELS[level]} explanation`);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to generate reading-level explanation.";
        setError(message);
        toast.error("Explanation generation failed", { description: message });
      } finally {
        setLoadingLevel(null);
      }
    },
    [documentId, explanations]
  );

  const activeExplanation = explanations[selectedLevel] ?? null;
  const isGenerating = loadingLevel === selectedLevel;

  const copyableText = activeExplanation
    ? [
        `# ${READING_LEVEL_LABELS[selectedLevel]} Explanation`,
        "",
        activeExplanation.overview,
        "",
        `Analogy: ${activeExplanation.analogy}`,
        "",
        `Why it matters: ${activeExplanation.whyItMatters}`,
        ...(activeExplanation.prerequisiteTerms.length > 0
          ? [
              "",
              "Key Terms:",
              ...activeExplanation.prerequisiteTerms.map(
                (t) => `- ${t.term}: ${t.plainDefinition}`
              ),
            ]
          : []),
        ...(activeExplanation.studyTips.length > 0
          ? ["", "Study Tips:", ...activeExplanation.studyTips.map((tip) => `- ${tip}`)]
          : []),
      ].join("\n")
    : "";

  return (
    <div className="space-y-4">
      {/* Reading-Level Toggle Bar */}
      <div className="border-border bg-card flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Reading Level
          </p>
          <p className="text-muted-foreground text-xs">
            {READING_LEVEL_DESCRIPTIONS[selectedLevel]}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Explanation reading level"
            className="border-border bg-muted inline-flex rounded-lg border p-1"
          >
            {LEVELS.map((level) => {
              const active = selectedLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={loadingLevel !== null}
                  onClick={() => void requestLevel(level, false)}
                  className={cn(
                    "focus-visible:outline-ring cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-2 disabled:opacity-60",
                    active
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {READING_LEVEL_LABELS[level]}
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loadingLevel !== null}
            onClick={() => void requestLevel(selectedLevel, true)}
            title="Re-generate this reading level using Gemini"
          >
            <RefreshCw
              className={cn("size-3.5", isGenerating && "animate-spin")}
              aria-hidden="true"
            />
            Regenerate
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isGenerating && <InsightTabSkeleton rows={3} />}

      {/* Error State */}
      {!isGenerating && error && (
        <ErrorState
          title={`Could not generate ${READING_LEVEL_LABELS[selectedLevel]} explanation`}
          description={error}
          onRetry={() => void requestLevel(selectedLevel, true)}
          retryLabel="Retry Generation"
        />
      )}

      {/* Explanation Content */}
      {!isGenerating && !error && activeExplanation && (
        <div className="space-y-4">
          <div className="border-border bg-card space-y-4 rounded-2xl border p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="subtle">
                  <Sparkles className="size-3" aria-hidden="true" />
                  {READING_LEVEL_LABELS[selectedLevel]} Level
                </Badge>
              </div>
              <CopyButton
                text={copyableText}
                label="Copy Explanation"
                toastMessage="Explanation copied to clipboard"
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-foreground font-serif text-lg font-semibold tracking-tight">
                Plain-Language Walkthrough
              </h3>
              <p className="type-body text-foreground/95 whitespace-pre-line">
                {activeExplanation.overview}
              </p>
            </div>

            {activeExplanation.analogy && activeExplanation.analogy !== "not found" && (
              <div className="border-primary/20 bg-primary-subtle/40 rounded-xl border p-4">
                <p className="text-primary-subtle-foreground mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                  <Lightbulb className="size-3.5" aria-hidden="true" />
                  Real-World Analogy
                </p>
                <p className="text-foreground text-sm leading-relaxed">
                  {activeExplanation.analogy}
                </p>
              </div>
            )}

            <div className="border-border/80 bg-muted/35 rounded-xl border p-4">
              <p className="text-muted-foreground mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                <GraduationCap className="text-primary size-3.5" aria-hidden="true" />
                Why It Matters for Your Coursework
              </p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {activeExplanation.whyItMatters}
              </p>
            </div>
          </div>

          {activeExplanation.prerequisiteTerms.length > 0 && (
            <div className="border-border bg-card space-y-3 rounded-2xl border p-5 shadow-2xs">
              <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
                <BookOpen className="text-primary size-4" aria-hidden="true" />
                Key Terms Demystified ({activeExplanation.prerequisiteTerms.length})
              </h3>
              <dl className="grid gap-3 sm:grid-cols-2">
                {activeExplanation.prerequisiteTerms.map((item, idx) => (
                  <div
                    key={`${item.term}-${idx}`}
                    className="border-border/80 bg-muted/25 rounded-xl border p-3.5"
                  >
                    <dt className="text-foreground text-sm font-semibold">{item.term}</dt>
                    <dd className="text-muted-foreground mt-1 text-xs leading-relaxed">
                      {item.plainDefinition}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {activeExplanation.studyTips.length > 0 && (
            <div className="border-border bg-card space-y-2.5 rounded-2xl border p-5 shadow-2xs">
              <h3 className="text-foreground text-sm font-semibold">Active Study Tips</h3>
              <ul className="text-muted-foreground space-y-2 text-sm">
                {activeExplanation.studyTips.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="bg-primary-subtle text-primary-subtle-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold">
                      {idx + 1}
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
