"use client";

import * as React from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "next-themes";
import {
  Activity,
  Download,
  FileCode,
  GitBranch,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  PipelineStageNode,
  type PipelineStageFlowNode,
} from "@/components/workflow/pipeline-stage-node";
import { StageInspector } from "@/components/workflow/stage-inspector";
import { DEFAULT_NODE_POSITIONS, WORKFLOW_EDGES } from "@/lib/workflow/layout";
import {
  buildWorkflowSvgString,
  downloadPngFromSvg,
  downloadSvgFile,
} from "@/lib/workflow/export-diagram";
import { cn } from "@/lib/utils";
import type { WorkflowSnapshotDTO, WorkflowStageId } from "@/lib/workflow/types";

interface WorkflowCanvasProps {
  initialSnapshot: WorkflowSnapshotDTO;
}

const NODE_TYPES = {
  pipelineStage: PipelineStageNode,
};

function buildFlowNodes(
  snapshot: WorkflowSnapshotDTO,
  selectedId: WorkflowStageId,
  existingPositions?: Map<string, { x: number; y: number }>
): PipelineStageFlowNode[] {
  return snapshot.stages.map((stage) => ({
    id: stage.id,
    type: "pipelineStage",
    position: existingPositions?.get(stage.id) ?? DEFAULT_NODE_POSITIONS[stage.id],
    data: {
      stage,
      isSelected: stage.id === selectedId,
    },
  }));
}

function buildFlowEdges(snapshot: WorkflowSnapshotDTO): Edge[] {
  const stageMap = new Map(snapshot.stages.map((s) => [s.id, s]));
  return WORKFLOW_EDGES.map((edge) => {
    const targetStage = stageMap.get(edge.target);
    const isAnimated = snapshot.activeJobsCount > 0 || (targetStage?.activeCount ?? 0) > 0;
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      animated: isAnimated,
      type: "smoothstep",
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 16,
        height: 16,
      },
      style: {
        strokeWidth: 1.8,
      },
      labelStyle: {
        fontSize: 10,
        fontFamily: "var(--font-mono, monospace)",
      },
    };
  });
}

export function WorkflowCanvas({ initialSnapshot }: WorkflowCanvasProps) {
  const { resolvedTheme } = useTheme();
  const [snapshot, setSnapshot] = React.useState<WorkflowSnapshotDTO>(initialSnapshot);
  const [selectedStageId, setSelectedStageId] = React.useState<WorkflowStageId>("route");
  const [livePolling, setLivePolling] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [exportingPng, setExportingPng] = React.useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<PipelineStageFlowNode>(
    buildFlowNodes(initialSnapshot, "route")
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(buildFlowEdges(initialSnapshot));

  // Sync updated telemetry & selection into React Flow nodes while preserving user drag positions
  const syncGraph = React.useCallback(
    (nextSnapshot: WorkflowSnapshotDTO, nextSelectedId: WorkflowStageId) => {
      setNodes((prev) => {
        const posMap = new Map(prev.map((n) => [n.id, n.position]));
        return buildFlowNodes(nextSnapshot, nextSelectedId, posMap);
      });
      setEdges(buildFlowEdges(nextSnapshot));
    },
    [setEdges, setNodes]
  );

  const refreshTelemetry = React.useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch("/api/workflow", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to fetch workflow metrics.");
        const next: WorkflowSnapshotDTO = await res.json();
        setSnapshot(next);
        syncGraph(next, selectedStageId);
      } catch (err) {
        if (!silent) {
          toast.error("Could not refresh workflow telemetry", {
            description: err instanceof Error ? err.message : "Unknown error",
          });
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [selectedStageId, syncGraph]
  );

  // Optional 10s background live polling
  React.useEffect(() => {
    if (!livePolling) return;
    const interval = setInterval(() => {
      void refreshTelemetry(true);
    }, 10_000);
    return () => clearInterval(interval);
  }, [livePolling, refreshTelemetry]);

  const handleNodeClick: NodeMouseHandler<PipelineStageFlowNode> = React.useCallback(
    (_event, node) => {
      const stageId = node.id as WorkflowStageId;
      setSelectedStageId(stageId);
      setNodes((prev) =>
        prev.map((n) => ({
          ...n,
          data: {
            ...n.data,
            isSelected: n.id === stageId,
          },
        }))
      );
    },
    [setNodes]
  );

  const handleResetLayout = () => {
    setNodes(buildFlowNodes(snapshot, selectedStageId));
    toast.success("Pipeline layout reset");
  };

  const getCustomPositions = (): Partial<Record<WorkflowStageId, { x: number; y: number }>> => {
    const out: Partial<Record<WorkflowStageId, { x: number; y: number }>> = {};
    for (const n of nodes) {
      out[n.id as WorkflowStageId] = n.position;
    }
    return out;
  };

  const handleExportSvg = () => {
    const svg = buildWorkflowSvgString(snapshot, getCustomPositions(), {
      isDark: resolvedTheme === "dark",
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadSvgFile(svg, `studylens-workflow-${stamp}.svg`);
    toast.success("Exported pipeline diagram as SVG");
  };

  const handleExportPng = async () => {
    setExportingPng(true);
    try {
      const svg = buildWorkflowSvgString(snapshot, getCustomPositions(), {
        isDark: resolvedTheme === "dark",
      });
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadPngFromSvg(svg, `studylens-workflow-${stamp}.png`, 2);
      toast.success("Exported pipeline diagram as PNG (2× high-DPI)");
    } catch (err) {
      toast.error("PNG export failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setExportingPng(false);
    }
  };

  const selectedStage = snapshot.stages.find((s) => s.id === selectedStageId) ?? snapshot.stages[0];

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <GitBranch className="size-3.5" aria-hidden="true" />
              Interactive Live Pipeline
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                "gap-1.5 font-mono text-[11px]",
                snapshot.activeJobsCount > 0
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "text-muted-foreground"
              )}
            >
              <span
                className={cn(
                  "size-2 rounded-full",
                  snapshot.activeJobsCount > 0
                    ? "animate-pulse bg-emerald-500"
                    : "bg-emerald-500/60"
                )}
              />
              {snapshot.activeJobsCount > 0
                ? `${snapshot.activeJobsCount} job(s) running`
                : "Pipeline idle · live DB stats"}
            </Badge>
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
            Document Processing Workflow
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Drag, zoom, and click any stage to inspect live SQLite throughput, average latency,
            failure rates, and recent execution logs from intake to automated export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLivePolling((v) => !v)}
            aria-pressed={livePolling}
          >
            <Activity
              className={cn(
                "mr-1.5 size-3.5",
                livePolling && "text-emerald-600 dark:text-emerald-400"
              )}
            />
            {livePolling ? "Live: On" : "Live: Off"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void refreshTelemetry(false)}
          >
            <RefreshCw className={cn("mr-1.5 size-3.5", refreshing && "animate-spin")} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={handleResetLayout}>
            <RotateCcw className="mr-1.5 size-3.5" />
            Reset Layout
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportSvg}>
            <FileCode className="mr-1.5 size-3.5" />
            Export SVG
          </Button>
          <Button size="sm" disabled={exportingPng} onClick={() => void handleExportPng()}>
            {exportingPng ? (
              <Download className="mr-1.5 size-3.5 animate-bounce" />
            ) : (
              <ImageIcon className="mr-1.5 size-3.5" />
            )}
            Export PNG
          </Button>
        </div>
      </div>

      {/* Pipeline Summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-3.5">
            <p className="text-muted-foreground text-xs font-medium">Documents Processed</p>
            <p className="mt-1 font-mono text-2xl font-semibold">{snapshot.totalDocuments}</p>
            <p className="text-muted-foreground text-xs">
              {snapshot.totalJobs} total pipeline jobs
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-muted-foreground text-xs font-medium">Text vs. Vision Routing</p>
            <p className="mt-1 font-mono text-2xl font-semibold">
              {snapshot.textRoutedCount} / {snapshot.visionRoutedCount}
            </p>
            <p className="text-muted-foreground text-xs">Digital text path vs. Gemini Vision OCR</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-muted-foreground text-xs font-medium">Job Completion Rate</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
              {snapshot.overallSuccessRatePct}%
            </p>
            <p className="text-muted-foreground text-xs">With isolated per-step partial recovery</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-muted-foreground text-xs font-medium">Avg End-to-End Duration</p>
            <p className="mt-1 font-mono text-2xl font-semibold">
              {snapshot.avgPipelineMs !== null ? `${snapshot.avgPipelineMs}ms` : "—"}
            </p>
            <p className="text-muted-foreground text-xs">
              Updated {new Date(snapshot.generatedAt).toLocaleTimeString()}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive React Flow Diagram + Clicked Stage Inspector */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-8">
          <div className="bg-muted/30 flex items-center justify-between border-b px-3.5 py-2 text-xs">
            <span className="font-medium">
              Interactive Pipeline Graph — Click any node to view runs &amp; logs
            </span>
            <span className="text-muted-foreground hidden font-mono text-[11px] sm:inline">
              9 stages · drag nodes · scroll to zoom
            </span>
          </div>
          <div className="h-[540px] w-full">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={handleNodeClick}
              fitView
              fitViewOptions={{ padding: 0.14 }}
              minZoom={0.35}
              maxZoom={1.6}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable className="!bg-card !border-border !rounded-lg !border" />
            </ReactFlow>
          </div>
        </Card>

        <div className="xl:col-span-4">
          <StageInspector stage={selectedStage} />
        </div>
      </div>
    </div>
  );
}
