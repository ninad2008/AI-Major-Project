"use client";

import * as React from "react";
import { BarChart3, Clock, ShieldAlert, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TestCaseDTO } from "@/lib/test-cases/types";

interface ResultsChartProps {
  testCases: TestCaseDTO[];
  runningSlugs: Set<string>;
}

const SHORT_LABELS: Record<string, string> = {
  "clean-pdf-lecture-notes": "Clean PDF",
  "scanned-pdf-syllabus": "Scanned PDF",
  "docx-assignment-brief": "DOCX Brief",
  "pptx-slides-with-diagrams": "PPTX Charts",
  "blurry-whiteboard-timetable": "Blurry Image",
};

export function ResultsChart({ testCases, runningSlugs }: ResultsChartProps) {
  const [metric, setMetric] = React.useState<"accuracy" | "latency">("accuracy");
  const [focusedSlug, setFocusedSlug] = React.useState<string | null>(null);

  const maxLatency = React.useMemo(() => {
    const vals = testCases.map((tc) => tc.latestRun?.latencyMs ?? 0);
    return Math.max(500, ...vals);
  }, [testCases]);

  const focusedCase =
    testCases.find((tc) => tc.slug === focusedSlug) ??
    testCases.find((tc) => tc.latestRun !== null) ??
    testCases[0];

  const chartHeight = 190;
  const barWidth = 56;
  const gap = 44;
  const paddingX = 48;
  const paddingTop = 26;
  const paddingBottom = 42;
  const svgWidth =
    paddingX * 2 + testCases.length * barWidth + Math.max(0, testCases.length - 1) * gap;
  const svgHeight = paddingTop + chartHeight + paddingBottom;

  const yTicks =
    metric === "accuracy"
      ? [0, 25, 50, 75, 100]
      : [
          0,
          Math.round(maxLatency * 0.25),
          Math.round(maxLatency * 0.5),
          Math.round(maxLatency * 0.75),
          maxLatency,
        ];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="text-primary size-4" aria-hidden="true" />
            Benchmark Performance Across All 5 Scenarios
          </CardTitle>
          <CardDescription>
            Compare ground-truth factual accuracy and processing latency across clean text, scanned
            OCR, slides, and degraded images.
          </CardDescription>
        </div>

        <div
          role="tablist"
          aria-label="Chart metric selector"
          className="bg-muted inline-flex items-center rounded-lg p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={metric === "accuracy"}
            onClick={() => setMetric("accuracy")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors",
              metric === "accuracy"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Accuracy (%)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={metric === "latency"}
            onClick={() => setMetric("latency")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
              metric === "latency"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Clock className="size-3" aria-hidden="true" />
            Latency (ms)
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="mx-auto block h-auto w-full max-w-[680px]"
            role="img"
            aria-label={
              metric === "accuracy"
                ? "Bar chart showing factual accuracy percentage for each of the 5 test scenarios"
                : "Bar chart showing end-to-end processing latency in milliseconds for each of the 5 test scenarios"
            }
          >
            {/* Horizontal grid lines & Y axis labels */}
            {yTicks.map((tick, idx) => {
              const ratio = metric === "accuracy" ? tick / 100 : tick / maxLatency;
              const y = paddingTop + chartHeight - ratio * chartHeight;
              return (
                <g key={idx}>
                  <line
                    x1={paddingX - 8}
                    y1={y}
                    x2={svgWidth - paddingX + 12}
                    y2={y}
                    className="stroke-border"
                    strokeWidth={1}
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={paddingX - 14}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-muted-foreground font-mono text-[10px]"
                  >
                    {metric === "accuracy" ? `${tick}%` : `${tick}`}
                  </text>
                </g>
              );
            })}

            {/* 80% pass threshold reference line in accuracy view */}
            {metric === "accuracy" && (
              <g>
                <line
                  x1={paddingX - 8}
                  y1={paddingTop + chartHeight - 0.8 * chartHeight}
                  x2={svgWidth - paddingX + 12}
                  y2={paddingTop + chartHeight - 0.8 * chartHeight}
                  className="stroke-primary/60"
                  strokeWidth={1.25}
                  strokeDasharray="5 4"
                />
                <text
                  x={svgWidth - paddingX + 12}
                  y={paddingTop + chartHeight - 0.8 * chartHeight - 5}
                  textAnchor="end"
                  className="fill-primary font-mono text-[9.5px] font-medium"
                >
                  80% pass target
                </text>
              </g>
            )}

            {/* Scenario Bars */}
            {testCases.map((tc, i) => {
              const run = tc.latestRun;
              const isRunning = runningSlugs.has(tc.slug);
              const x = paddingX + i * (barWidth + gap);
              const value = !run ? 0 : metric === "accuracy" ? run.accuracyScore : run.latencyMs;
              const ratio =
                metric === "accuracy" ? Math.min(1, value / 100) : Math.min(1, value / maxLatency);
              const barH = run ? Math.max(6, Math.round(ratio * chartHeight)) : 14;
              const y = paddingTop + chartHeight - barH;

              const fillClass = !run
                ? "fill-muted stroke-border"
                : metric === "latency"
                  ? "fill-primary/85"
                  : run.hallucinationCount > 0 || run.status === "PARTIAL"
                    ? "fill-amber-500/85 dark:fill-amber-400/85"
                    : run.status === "FAILED" || run.status === "ERROR"
                      ? "fill-destructive/85"
                      : "fill-emerald-600/85 dark:fill-emerald-500/85";

              const label = SHORT_LABELS[tc.slug] ?? tc.sampleFilename;
              const isSelected = focusedCase?.slug === tc.slug;

              return (
                <g
                  key={tc.slug}
                  tabIndex={0}
                  role="button"
                  aria-label={`${tc.title}: ${run ? `${run.accuracyScore}% accuracy, ${run.passedFacts} of ${run.totalFacts} facts passed` : "not yet run"}`}
                  className="cursor-pointer outline-none"
                  onMouseEnter={() => setFocusedSlug(tc.slug)}
                  onFocus={() => setFocusedSlug(tc.slug)}
                  onClick={() => setFocusedSlug(tc.slug)}
                >
                  {isSelected && (
                    <rect
                      x={x - 6}
                      y={paddingTop - 8}
                      width={barWidth + 12}
                      height={chartHeight + 16}
                      rx={8}
                      className="fill-accent/40"
                    />
                  )}
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barH}
                    rx={6}
                    strokeWidth={run ? 0 : 1.2}
                    strokeDasharray={run ? undefined : "4 3"}
                    className={cn(
                      "transition-all duration-300",
                      fillClass,
                      isRunning && "animate-pulse"
                    )}
                  />
                  <text
                    x={x + barWidth / 2}
                    y={y - 7}
                    textAnchor="middle"
                    className="fill-foreground font-mono text-[11px] font-semibold"
                  >
                    {isRunning
                      ? "..."
                      : !run
                        ? "—"
                        : metric === "accuracy"
                          ? `${run.accuracyScore}%`
                          : `${run.latencyMs}ms`}
                  </text>
                  <text
                    x={x + barWidth / 2}
                    y={paddingTop + chartHeight + 18}
                    textAnchor="middle"
                    className="fill-foreground text-[10.5px] font-medium"
                  >
                    {label}
                  </text>
                  <text
                    x={x + barWidth / 2}
                    y={paddingTop + chartHeight + 32}
                    textAnchor="middle"
                    className="fill-muted-foreground font-mono text-[9.5px]"
                  >
                    {run
                      ? `${run.passedFacts}/${run.totalFacts} facts`
                      : `${tc.groundTruthFacts.length} facts`}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Focused scenario summary strip + Legend */}
        <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs">
          {focusedCase ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{focusedCase.title}:</span>
              {focusedCase.latestRun ? (
                <>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {focusedCase.latestRun.accuracyScore}% accuracy (
                    {focusedCase.latestRun.passedFacts}/{focusedCase.latestRun.totalFacts})
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    Route: {focusedCase.latestRun.actualRoute}
                  </Badge>
                  {focusedCase.latestRun.hallucinationCount === 0 ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="size-3.5" /> 0 hallucinations
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                      <ShieldAlert className="size-3.5" />{" "}
                      {focusedCase.latestRun.hallucinationCount} hallucination flag(s)
                    </span>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">
                  Not executed yet — click &ldquo;Run test&rdquo; or &ldquo;Run all&rdquo; to
                  evaluate.
                </span>
              )}
            </div>
          ) : null}

          <div className="text-muted-foreground flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-xs bg-emerald-600/85" /> Pass (&ge;80%, 0 flags)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-xs bg-amber-500/85" /> Partial / Flagged
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="bg-destructive/85 size-2.5 rounded-xs" /> Fail
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
