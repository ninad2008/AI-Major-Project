export type WorkflowStageId =
  | "upload"
  | "parse"
  | "route"
  | "summarise"
  | "image_understand"
  | "extract"
  | "validate"
  | "verify"
  | "save";

export interface WorkflowLogEntry {
  id: string;
  timestamp: string;
  documentId: string | null;
  documentTitle: string;
  status:
    | "SUCCEEDED"
    | "RUNNING"
    | "FAILED"
    | "PARTIAL"
    | "SKIPPED"
    | "VERIFIED"
    | "NEEDS_REVIEW"
    | "INCORRECT"
    | "UNREVIEWED";
  latencyMs: number | null;
  tokens: number | null;
  detail: string;
  errorMessage: string | null;
}

export interface WorkflowStageTelemetry {
  id: WorkflowStageId;
  order: number;
  title: string;
  shortLabel: string;
  category: "intake" | "routing" | "ai" | "quality" | "export";
  description: string;
  processedCount: number;
  succeededCount: number;
  failedCount: number;
  activeCount: number;
  avgLatencyMs: number | null;
  failureRatePct: number;
  totalTokens: number | null;
  highlightMetric: string;
  recentLogs: WorkflowLogEntry[];
}

export interface WorkflowSnapshotDTO {
  generatedAt: string;
  activeJobsCount: number;
  totalDocuments: number;
  totalJobs: number;
  textRoutedCount: number;
  visionRoutedCount: number;
  overallSuccessRatePct: number;
  avgPipelineMs: number | null;
  stages: WorkflowStageTelemetry[];
}
