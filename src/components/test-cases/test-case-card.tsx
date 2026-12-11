"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Clock,
  Cpu,
  ExternalLink,
  Eye,
  FileDown,
  FileImage,
  FileSpreadsheet,
  FileText,
  Play,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { QualityBadge } from "@/components/workspace/quality-badge";
import { cn } from "@/lib/utils";
import type { DocumentQualityRating } from "@/lib/document-quality";
import type { TestCaseCategory, TestCaseDTO } from "@/lib/test-cases/types";

interface TestCaseCardProps {
  testCase: TestCaseDTO;
  isRunning: boolean;
  onRun: (slug: string) => void;
}

const CATEGORY_META: Record<
  TestCaseCategory,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  CLEAN_PDF: { label: "Clean Text PDF", icon: FileText },
  SCANNED_PDF: { label: "Scanned PDF (OCR)", icon: ScanLine },
  DOCX_BRIEF: { label: "DOCX Assignment", icon: FileText },
  PPTX_DIAGRAMS: { label: "PPTX + Diagrams", icon: FileSpreadsheet },
  BLURRY_IMAGE: { label: "Blurry Image", icon: FileImage },
};

function statusBadgeConfig(status?: string) {
  switch (status) {
    case "PASSED":
      return {
        label: "Passed",
        className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        icon: CheckCircle2,
      };
    case "PARTIAL":
      return {
        label: "Partial",
        className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
        icon: AlertTriangle,
      };
    case "FAILED":
    case "ERROR":
      return {
        label: status === "ERROR" ? "Error" : "Failed",
        className: "border-destructive/30 bg-destructive/10 text-destructive",
        icon: XCircle,
      };
    default:
      return {
        label: "Not Run",
        className: "border-border bg-muted text-muted-foreground",
        icon: CircleDashed,
      };
  }
}

export function TestCaseCard({ testCase, isRunning, onRun }: TestCaseCardProps) {
  const [expanded, setExpanded] = React.useState(true);
  const run = testCase.latestRun;
  const catMeta = CATEGORY_META[testCase.category] ?? {
    label: testCase.category,
    icon: FileText,
  };
  const CatIcon = catMeta.icon;
  const statusMeta = statusBadgeConfig(run?.status);
  const StatusIcon = statusMeta.icon;

  const factMap = React.useMemo(() => {
    const map = new Map<
      string,
      typeof run extends null ? never : NonNullable<typeof run>["factResults"][number]
    >();
    for (const r of run?.factResults ?? []) {
      map.set(r.factId, r);
    }
    return map;
  }, [run]);

  return (
    <Card className="overflow-hidden transition-shadow hover:shadow-sm">
      <CardHeader className="gap-3 pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="gap-1 font-medium">
                <CatIcon className="size-3.5" aria-hidden="true" />
                {catMeta.label}
              </Badge>
              <Badge variant="outline" className={cn("gap-1 font-medium", statusMeta.className)}>
                <StatusIcon className="size-3.5" aria-hidden="true" />
                {statusMeta.label}
              </Badge>
              {run?.actualQuality && (
                <QualityBadge rating={run.actualQuality as DocumentQualityRating} />
              )}
              <Badge variant="outline" className="font-mono text-[11px]">
                {run ? `Route: ${run.actualRoute}` : `Expected: ${testCase.expectedRoute}`}
              </Badge>
              {run && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {run.mode === "mock" ? "Mock Mode" : "Live Gemini"}
                </Badge>
              )}
            </div>

            <CardTitle className="font-serif text-lg leading-snug">{testCase.title}</CardTitle>
            <CardDescription className="max-w-3xl text-sm">{testCase.description}</CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <a
                href={`/api/test-cases/${testCase.slug}/sample`}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open bundled sample ${testCase.sampleFilename}`}
              >
                <FileDown className="mr-1.5 size-3.5" aria-hidden="true" />
                Sample File
              </a>
            </Button>

            {run?.documentId && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/documents/${run.documentId}`}>
                  <Eye className="mr-1.5 size-3.5" aria-hidden="true" />
                  Inspect Source
                </Link>
              </Button>
            )}

            <Button
              size="sm"
              disabled={isRunning}
              onClick={() => onRun(testCase.slug)}
              aria-label={`Run test for ${testCase.title}`}
            >
              <Play className={cn("mr-1.5 size-3.5", isRunning && "animate-spin")} />
              {isRunning ? "Running…" : run ? "Re-run test" : "Run test"}
            </Button>
          </div>
        </div>

        {/* Summary Metrics Bar */}
        <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="text-muted-foreground">Accuracy: </span>
              <span
                className={cn(
                  "font-mono font-semibold",
                  !run
                    ? "text-muted-foreground"
                    : run.accuracyScore >= 80
                      ? "text-emerald-700 dark:text-emerald-400"
                      : run.accuracyScore >= 50
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-destructive"
                )}
              >
                {run ? `${run.accuracyScore}%` : "—"}
              </span>
            </div>

            <div>
              <span className="text-muted-foreground">Facts Passed: </span>
              <span className="font-mono font-semibold">
                {run
                  ? `${run.passedFacts} / ${run.totalFacts}`
                  : `0 / ${testCase.groundTruthFacts.length}`}
              </span>
            </div>

            <div className="inline-flex items-center gap-1">
              <span className="text-muted-foreground">Hallucinations: </span>
              {!run ? (
                <span className="text-muted-foreground font-mono">—</span>
              ) : run.hallucinationCount === 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="size-3.5" /> 0 flags
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                  <ShieldAlert className="size-3.5" /> {run.hallucinationCount} flag(s)
                </span>
              )}
            </div>

            {run && (
              <>
                <div className="inline-flex items-center gap-1 font-mono">
                  <Clock className="text-muted-foreground size-3.5" />
                  {run.latencyMs}ms
                </div>
                <div className="inline-flex items-center gap-1 font-mono">
                  <Cpu className="text-muted-foreground size-3.5" />
                  {run.totalTokens.toLocaleString()} tok
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 font-medium"
            aria-expanded={expanded}
          >
            {expanded ? "Hide ground-truth checks" : "Show ground-truth checks"}
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-4 border-t pt-4">
          {run?.errorMessage && (
            <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3.5 py-2.5 text-xs">
              <strong className="font-semibold">Pipeline Error:</strong> {run.errorMessage}
            </div>
          )}

          {/* Ground Truth Per-Fact Table */}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-muted/50 text-muted-foreground border-b">
                  <th className="w-20 px-3 py-2 font-medium">Result</th>
                  <th className="px-3 py-2 font-medium">Expected Fact (Ground Truth)</th>
                  <th className="px-3 py-2 font-medium">AI Output Evidence</th>
                  <th className="w-32 px-3 py-2 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {testCase.groundTruthFacts.map((fact) => {
                  const res = factMap.get(fact.id);
                  return (
                    <tr key={fact.id} className="hover:bg-muted/20 align-top">
                      <td className="px-3 py-2.5">
                        {!res ? (
                          <span className="text-muted-foreground inline-flex items-center gap-1">
                            <CircleDashed className="size-3.5" /> Pending
                          </span>
                        ) : res.passed ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="size-3.5" /> Pass
                          </span>
                        ) : (
                          <span className="text-destructive inline-flex items-center gap-1 font-semibold">
                            <XCircle className="size-3.5" /> Fail
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-foreground font-medium">{fact.label}</span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "px-1.5 py-0 text-[10px]",
                              fact.mustFlagUnclear &&
                                "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                            )}
                          >
                            {fact.category}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground mt-0.5 leading-relaxed">
                          {fact.expectedValue}
                        </p>
                      </td>

                      <td className="px-3 py-2.5">
                        {!res ? (
                          <span className="text-muted-foreground italic">
                            Run test to compare AI extraction against this ground-truth fact.
                          </span>
                        ) : res.matchedExcerpt ? (
                          <div className="space-y-0.5">
                            <p className="text-foreground/90 font-mono text-[11px] leading-relaxed">
                              {res.matchedExcerpt}
                            </p>
                            <p className="text-muted-foreground text-[11px]">{res.reason}</p>
                          </div>
                        ) : (
                          <p className="text-destructive/90 leading-relaxed">{res.reason}</p>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        {run?.documentId ? (
                          <Link
                            href={`/documents/${run.documentId}`}
                            className="text-primary inline-flex items-center gap-1 font-mono text-[11px] font-medium hover:underline"
                          >
                            {fact.sourceLocation}
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </Link>
                        ) : (
                          <a
                            href={`/api/test-cases/${testCase.slug}/sample`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 font-mono text-[11px]"
                          >
                            {fact.sourceLocation}
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Hallucination Flags Section */}
          {run && (
            <div
              className={cn(
                "rounded-lg border px-3.5 py-2.5 text-xs",
                run.hallucinations.length === 0
                  ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200"
              )}
            >
              {run.hallucinations.length === 0 ? (
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Hallucination Audit Clean:</strong> Zero fabricated claims,
                    out-of-bounds citations, or invented values for obscured regions.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
                    <span>{run.hallucinations.length} Hallucination Flag(s) Detected</span>
                  </div>
                  <ul className="list-disc space-y-1.5 pl-6">
                    {run.hallucinations.map((flag) => (
                      <li key={flag.id}>
                        <span className="font-semibold">
                          [{flag.severity}] {flag.category}:
                        </span>{" "}
                        <span className="font-mono">{flag.claim}</span> — {flag.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
