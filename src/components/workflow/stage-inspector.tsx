"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Loader2,
  Terminal,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type {
  WorkflowLogEntry,
  WorkflowStageId,
  WorkflowStageTelemetry,
} from "@/lib/workflow/types";

interface StageInspectorProps {
  stage: WorkflowStageTelemetry;
}

const STAGE_QUICK_LINK: Partial<Record<WorkflowStageId, { label: string; href: string }>> = {
  upload: { label: "Upload Document", href: "/documents/new" },
  summarise: { label: "Tune in Prompt Lab", href: "/prompt-lab" },
  image_understand: { label: "Tune in Prompt Lab", href: "/prompt-lab" },
  extract: { label: "Tune in Prompt Lab", href: "/prompt-lab" },
  validate: { label: "Run Test Cases", href: "/test-cases" },
  verify: { label: "Open Library", href: "/library" },
  save: { label: "Configure Automation", href: "/automation" },
};

function LogStatusBadge({ status }: { status: WorkflowLogEntry["status"] }) {
  const isOk = status === "SUCCEEDED" || status === "VERIFIED";
  const isRunning = status === "RUNNING";
  const isFail = status === "FAILED" || status === "INCORRECT";

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 font-mono text-[10px]",
        isOk && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        isRunning && "border-primary/40 bg-primary/10 text-primary",
        isFail && "border-destructive/30 bg-destructive/10 text-destructive",
        !isOk &&
          !isRunning &&
          !isFail &&
          "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
      )}
    >
      {isOk ? (
        <CheckCircle2 className="size-3" />
      ) : isRunning ? (
        <Loader2 className="size-3 animate-spin" />
      ) : isFail ? (
        <XCircle className="size-3" />
      ) : (
        <AlertTriangle className="size-3" />
      )}
      {status}
    </Badge>
  );
}

export function StageInspector({ stage }: StageInspectorProps) {
  const quickLink = STAGE_QUICK_LINK[stage.id];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <Badge variant="secondary" className="font-mono text-[10.5px]">
              STEP {stage.order} · {stage.category.toUpperCase()}
            </Badge>
            <CardTitle className="font-serif text-lg">{stage.title}</CardTitle>
          </div>

          {quickLink && (
            <Button variant="outline" size="sm" asChild className="shrink-0 text-xs">
              <Link href={quickLink.href}>
                {quickLink.label}
                <ArrowUpRight className="ml-1 size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
        <CardDescription className="text-xs leading-relaxed">{stage.description}</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4 border-t pt-4">
        {/* Stage KPI Grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="bg-muted/40 rounded-lg border px-3 py-2">
            <p className="text-muted-foreground text-[11px]">Processed</p>
            <p className="font-mono text-base font-semibold">{stage.processedCount}</p>
          </div>
          <div className="bg-muted/40 rounded-lg border px-3 py-2">
            <p className="text-muted-foreground text-[11px]">Avg Latency</p>
            <p className="font-mono text-base font-semibold">
              {stage.avgLatencyMs !== null ? `${stage.avgLatencyMs}ms` : "—"}
            </p>
          </div>
          <div className="bg-muted/40 rounded-lg border px-3 py-2">
            <p className="text-muted-foreground text-[11px]">Failure Rate</p>
            <p
              className={cn(
                "font-mono text-base font-semibold",
                stage.failureRatePct >= 15
                  ? "text-destructive"
                  : stage.failureRatePct > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400"
              )}
            >
              {stage.failureRatePct}%
            </p>
          </div>
          <div className="bg-muted/40 rounded-lg border px-3 py-2">
            <p className="text-muted-foreground text-[11px]">
              {stage.totalTokens !== null ? "Total Tokens" : "Summary"}
            </p>
            <p className="truncate font-mono text-sm font-semibold" title={stage.highlightMetric}>
              {stage.totalTokens !== null
                ? stage.totalTokens.toLocaleString()
                : stage.highlightMetric}
            </p>
          </div>
        </div>

        {/* Recent Runs & Logs */}
        <div className="flex flex-1 flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
              <Terminal className="text-primary size-3.5" aria-hidden="true" />
              Recent Runs &amp; Stage Logs ({stage.recentLogs.length})
            </h3>
          </div>

          {stage.recentLogs.length === 0 ? (
            <div className="text-muted-foreground bg-muted/30 flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center text-xs">
              <p>No executions recorded for this stage yet.</p>
              <p className="mt-1">
                Upload a document or run a Test Case to see live telemetry logs here.
              </p>
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {stage.recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="bg-background hover:bg-muted/25 rounded-lg border p-3 text-xs transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {log.documentId ? (
                        <Link
                          href={`/documents/${log.documentId}`}
                          className="text-foreground hover:text-primary inline-flex items-center gap-1 font-medium hover:underline"
                        >
                          <span className="truncate">{log.documentTitle}</span>
                          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="font-medium">{log.documentTitle}</span>
                      )}
                    </div>
                    <LogStatusBadge status={log.status} />
                  </div>

                  <p className="text-muted-foreground mt-1 font-mono text-[11px] leading-relaxed">
                    {log.detail}
                  </p>

                  {log.errorMessage && (
                    <div className="border-destructive/30 bg-destructive/10 text-destructive mt-2 rounded border px-2.5 py-1.5 font-mono text-[11px]">
                      {log.errorMessage}
                    </div>
                  )}

                  <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-3 font-mono text-[10.5px]">
                    <span>{new Date(log.timestamp).toLocaleString()}</span>
                    {log.latencyMs !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {log.latencyMs}ms
                      </span>
                    )}
                    {log.tokens !== null && log.tokens > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="size-3" />
                        {log.tokens.toLocaleString()} tok
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
