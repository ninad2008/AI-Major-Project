"use client";

import * as React from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ResultsChart } from "@/components/test-cases/results-chart";
import { TestCaseCard } from "@/components/test-cases/test-case-card";
import { cn } from "@/lib/utils";
import type { TestCaseDTO } from "@/lib/test-cases/types";

interface TestCasesDashboardProps {
  initialTestCases: TestCaseDTO[];
  isMockMode: boolean;
}

type FilterMode = "all" | "passed" | "attention" | "pending";

export function TestCasesDashboard({ initialTestCases, isMockMode }: TestCasesDashboardProps) {
  const [testCases, setTestCases] = React.useState<TestCaseDTO[]>(initialTestCases);
  const [runningSlugs, setRunningSlugs] = React.useState<Set<string>>(new Set());
  const [runAllProgress, setRunAllProgress] = React.useState<{
    current: number;
    total: number;
  } | null>(null);
  const [filter, setFilter] = React.useState<FilterMode>("all");

  const runSingle = React.useCallback(async (slug: string, silent = false) => {
    setRunningSlugs((prev) => new Set(prev).add(slug));
    try {
      const res = await fetch("/api/test-cases/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to execute test case.");
      }

      const updated: TestCaseDTO = data.testCase;
      setTestCases((prev) => prev.map((tc) => (tc.slug === updated.slug ? updated : tc)));

      if (!silent) {
        const score = updated.latestRun?.accuracyScore ?? 0;
        const flags = updated.latestRun?.hallucinationCount ?? 0;
        toast.success(`${updated.title} — ${score}% accuracy`, {
          description:
            flags === 0
              ? `${updated.latestRun?.passedFacts}/${updated.latestRun?.totalFacts} ground-truth facts passed with 0 hallucinations.`
              : `${flags} hallucination flag(s) detected — review details below.`,
        });
      }
      return updated;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Test execution failed.";
      if (!silent) {
        toast.error("Test run failed", { description: message });
      }
      return null;
    } finally {
      setRunningSlugs((prev) => {
        const next = new Set(prev);
        next.delete(slug);
        return next;
      });
    }
  }, []);

  const handleRunAll = React.useCallback(async () => {
    const slugs = testCases.map((tc) => tc.slug);
    setRunAllProgress({ current: 0, total: slugs.length });

    let passedCount = 0;
    let totalFlags = 0;

    for (let i = 0; i < slugs.length; i++) {
      setRunAllProgress({ current: i + 1, total: slugs.length });
      const updated = await runSingle(slugs[i], true);
      if (updated?.latestRun) {
        if (updated.latestRun.status === "PASSED") passedCount += 1;
        totalFlags += updated.latestRun.hallucinationCount;
      }
    }

    setRunAllProgress(null);
    toast.success(`Completed all ${slugs.length} benchmark scenarios`, {
      description: `${passedCount}/${slugs.length} passed with ${totalFlags} hallucination flag(s).`,
    });
  }, [runSingle, testCases]);

  // Aggregate metrics across scenarios with runs
  const summary = React.useMemo(() => {
    const withRuns = testCases.filter((tc) => tc.latestRun !== null);
    const totalScenarios = testCases.length;
    const passedScenarios = withRuns.filter((tc) => tc.latestRun?.status === "PASSED").length;
    const totalFacts = testCases.reduce((acc, tc) => acc + tc.groundTruthFacts.length, 0);
    const passedFacts = withRuns.reduce((acc, tc) => acc + (tc.latestRun?.passedFacts ?? 0), 0);
    const totalEvaluatedFacts = withRuns.reduce(
      (acc, tc) => acc + (tc.latestRun?.totalFacts ?? 0),
      0
    );
    const hallucinationFlags = withRuns.reduce(
      (acc, tc) => acc + (tc.latestRun?.hallucinationCount ?? 0),
      0
    );
    const avgAccuracy =
      withRuns.length > 0
        ? Math.round(
            withRuns.reduce((acc, tc) => acc + (tc.latestRun?.accuracyScore ?? 0), 0) /
              withRuns.length
          )
        : null;

    return {
      runCount: withRuns.length,
      totalScenarios,
      passedScenarios,
      totalFacts,
      passedFacts,
      totalEvaluatedFacts,
      hallucinationFlags,
      avgAccuracy,
    };
  }, [testCases]);

  const filteredCases = React.useMemo(() => {
    return testCases.filter((tc) => {
      if (filter === "all") return true;
      if (filter === "pending") return !tc.latestRun;
      if (filter === "passed") return tc.latestRun?.status === "PASSED";
      return (
        tc.latestRun !== null &&
        (tc.latestRun.status !== "PASSED" || tc.latestRun.hallucinationCount > 0)
      );
    });
  }, [filter, testCases]);

  const isRunningAny = runningSlugs.size > 0 || runAllProgress !== null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              Ground-Truth Evaluation Suite
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              {isMockMode ? "Offline Mock Mode" : "Live Gemini Multimodal"}
            </Badge>
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
            Extraction Test Cases
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Evaluate StudyLens against 5 bundled academic sample files in{" "}
            <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">/samples</code>—from
            clean lecture PDFs to scanned syllabi, charts, and blurry whiteboards—with per-fact
            pass/fail verification and hallucination checks.
          </p>
        </div>

        <Button size="default" disabled={isRunningAny} onClick={handleRunAll} className="shrink-0">
          <PlayCircle
            className={cn("mr-2 size-4", runAllProgress && "animate-spin")}
            aria-hidden="true"
          />
          {runAllProgress
            ? `Running ${runAllProgress.current} of ${runAllProgress.total}…`
            : `Run all (${testCases.length})`}
        </Button>
      </div>

      {/* Overall Results KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs font-medium">Average Accuracy</p>
              <p className="font-mono text-2xl font-semibold tracking-tight">
                {summary.avgAccuracy !== null ? `${summary.avgAccuracy}%` : "—"}
              </p>
              <p className="text-muted-foreground text-xs">
                {summary.runCount > 0
                  ? `Across ${summary.runCount} of ${summary.totalScenarios} run scenarios`
                  : "Run benchmarks to measure"}
              </p>
            </div>
            <div className="bg-primary/10 text-primary rounded-lg p-2">
              <Target className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs font-medium">Ground-Truth Facts Passed</p>
              <p className="font-mono text-2xl font-semibold tracking-tight">
                {summary.runCount > 0
                  ? `${summary.passedFacts} / ${summary.totalEvaluatedFacts}`
                  : `0 / ${summary.totalFacts}`}
              </p>
              <p className="text-muted-foreground text-xs">
                {summary.totalFacts} total benchmark assertions
              </p>
            </div>
            <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs font-medium">Hallucination Flags</p>
              <p
                className={cn(
                  "font-mono text-2xl font-semibold tracking-tight",
                  summary.runCount > 0 && summary.hallucinationFlags === 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : summary.hallucinationFlags > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : ""
                )}
              >
                {summary.runCount > 0 ? summary.hallucinationFlags : "—"}
              </p>
              <p className="text-muted-foreground text-xs">
                {summary.runCount === 0
                  ? "Checks fabricated & ungrounded claims"
                  : summary.hallucinationFlags === 0
                    ? "Zero fabrications detected"
                    : "Review flagged assertions below"}
              </p>
            </div>
            <div
              className={cn(
                "rounded-lg p-2",
                summary.hallucinationFlags > 0
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              )}
            >
              {summary.hallucinationFlags > 0 ? (
                <ShieldAlert className="size-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-4" aria-hidden="true" />
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs font-medium">Scenarios Passed</p>
              <p className="font-mono text-2xl font-semibold tracking-tight">
                {summary.passedScenarios} / {summary.totalScenarios}
              </p>
              <p className="text-muted-foreground text-xs">
                Pass bar: &ge;80% accuracy &amp; 0 flags
              </p>
            </div>
            <div className="bg-primary/10 text-primary rounded-lg p-2">
              <Sparkles className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Overall Results Chart */}
      <ResultsChart testCases={testCases} runningSlugs={runningSlugs} />

      {/* Filter Bar + Scenario Cards */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold">
            Bundled Benchmark Scenarios ({filteredCases.length})
          </h2>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter test cases"
          >
            {(
              [
                { id: "all", label: `All (${testCases.length})` },
                { id: "passed", label: `Passed (${summary.passedScenarios})` },
                {
                  id: "attention",
                  label: `Needs Attention (${testCases.filter((tc) => tc.latestRun && (tc.latestRun.status !== "PASSED" || tc.latestRun.hallucinationCount > 0)).length})`,
                },
                {
                  id: "pending",
                  label: `Not Run (${testCases.filter((tc) => !tc.latestRun).length})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={filter === opt.id}
                onClick={() => setFilter(opt.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  filter === opt.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {filteredCases.map((tc) => (
            <TestCaseCard
              key={tc.slug}
              testCase={tc}
              isRunning={runningSlugs.has(tc.slug)}
              onRun={(slug) => void runSingle(slug)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
