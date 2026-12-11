"use client";

import * as React from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import {
  CheckCircle2,
  Database,
  FileSearch,
  FolderArchive,
  GitFork,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowStageId, WorkflowStageTelemetry } from "@/lib/workflow/types";

export interface PipelineStageNodeData extends Record<string, unknown> {
  stage: WorkflowStageTelemetry;
  isSelected: boolean;
}

export type PipelineStageFlowNode = Node<PipelineStageNodeData, "pipelineStage">;

const STAGE_ICONS: Record<WorkflowStageId, React.ComponentType<{ className?: string }>> = {
  upload: Upload,
  parse: FileSearch,
  route: GitFork,
  summarise: Sparkles,
  image_understand: ImageIcon,
  extract: Database,
  validate: ShieldCheck,
  verify: CheckCircle2,
  save: FolderArchive,
};

const CATEGORY_TOP_BAR: Record<WorkflowStageTelemetry["category"], string> = {
  intake: "bg-primary",
  routing: "bg-amber-500",
  ai: "bg-indigo-500",
  quality: "bg-emerald-600",
  export: "bg-teal-600",
};

const CATEGORY_CHIP: Record<WorkflowStageTelemetry["category"], string> = {
  intake: "bg-primary/10 text-primary",
  routing: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  ai: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  quality: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  export: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
};

export const PipelineStageNode = React.memo(function PipelineStageNode({
  data,
}: NodeProps<PipelineStageFlowNode>) {
  const { stage, isSelected } = data;
  const Icon = STAGE_ICONS[stage.id] ?? Sparkles;
  const avgLabel = stage.avgLatencyMs !== null ? `${stage.avgLatencyMs}ms` : "—";

  const failColorClass =
    stage.failureRatePct >= 15
      ? "text-destructive"
      : stage.failureRatePct > 0
        ? "text-amber-600 dark:text-amber-400"
        : "text-emerald-700 dark:text-emerald-400";

  return (
    <div
      className={cn(
        "bg-card text-card-foreground relative w-[228px] overflow-hidden rounded-xl border shadow-xs transition-all",
        isSelected
          ? "border-primary ring-primary/25 shadow-md ring-2"
          : "border-border hover:border-primary/50 hover:shadow-sm"
      )}
    >
      {/* Top category accent bar */}
      <div className={cn("h-1.5 w-full", CATEGORY_TOP_BAR[stage.category])} />

      {/* Handles */}
      {stage.id !== "upload" && (
        <Handle
          type="target"
          position={Position.Left}
          className="!bg-primary !border-background !size-2.5 !border-2"
        />
      )}
      {stage.id !== "save" && (
        <Handle
          type="source"
          position={Position.Right}
          className="!bg-primary !border-background !size-2.5 !border-2"
        />
      )}

      <div className="space-y-2 px-3 py-2.5">
        {/* Header row */}
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
              CATEGORY_CHIP[stage.category]
            )}
          >
            <Icon className="size-3" aria-hidden="true" />
            STEP {stage.order}
          </span>

          {stage.activeCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
              <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
              {stage.activeCount} live
            </span>
          ) : (
            <span className="text-muted-foreground max-w-[115px] truncate font-mono text-[10px]">
              {stage.highlightMetric}
            </span>
          )}
        </div>

        {/* Title */}
        <div className="text-sm leading-tight font-semibold tracking-tight">{stage.shortLabel}</div>

        {/* Metrics Footer */}
        <div className="border-border/70 grid grid-cols-3 gap-1 border-t pt-2 text-[10px]">
          <div>
            <div className="text-muted-foreground">Processed</div>
            <div className="font-mono text-xs font-semibold">{stage.processedCount}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Avg Time</div>
            <div className="font-mono text-xs font-semibold">{avgLabel}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Fail Rate</div>
            <div className={cn("font-mono text-xs font-semibold", failColorClass)}>
              {stage.failureRatePct}%
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
