import type { DocumentFormat } from "@/lib/upload-validation";
import type { DocumentDiagnostic, DocumentQualityRating } from "@/lib/document-quality";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";

export type JobStatusValue = "QUEUED" | "PARSING" | "ANALYZING" | "EXTRACTING" | "DONE" | "FAILED";

export type JobStepKeyValue =
  "PARSE" | "SUMMARISATION" | "IMAGE_UNDERSTANDING" | "INFORMATION_EXTRACTION";

export type JobStepStatusValue = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED";

export const JOB_STATUS_LABELS: Record<JobStatusValue, string> = {
  QUEUED: "Queued",
  PARSING: "Parsing",
  ANALYZING: "Analyzing",
  EXTRACTING: "Extracting",
  DONE: "Done",
  FAILED: "Failed",
};

export const JOB_STEP_ORDER: JobStepKeyValue[] = [
  "PARSE",
  "SUMMARISATION",
  "IMAGE_UNDERSTANDING",
  "INFORMATION_EXTRACTION",
];

export const JOB_STEP_LABELS: Record<JobStepKeyValue, string> = {
  PARSE: "Parse & Route Document",
  SUMMARISATION: "Document Summarisation",
  IMAGE_UNDERSTANDING: "Image Understanding",
  INFORMATION_EXTRACTION: "Information Extraction",
};

export function isTerminalJobStatus(status: JobStatusValue): boolean {
  return status === "DONE" || status === "FAILED";
}

export interface ParseStepOutput {
  pageCount: number;
  sourceUnitCount: number;
  embeddedAssetCount: number;
  wordCount: number;
  requiresVisionOcr: boolean;
  scanQuality: "HIGH" | "MEDIUM" | "LOW" | null;
  routePath: "text" | "vision";
  routeReason: string;
  ocrReason?: string;
}

export interface ProcessingStepSnapshot {
  id: string;
  stepKey: JobStepKeyValue;
  label: string;
  status: JobStepStatusValue;
  attemptCount: number;
  promptSlug: string | null;
  promptVersion: number | null;
  routePath: string | null;
  output:
    | ParseStepOutput
    | DocumentSummarisationOutput
    | ImageUnderstandingOutput
    | InformationExtractionOutput
    | Record<string, unknown>
    | null;
  latencyMs: number | null;
  totalTokens: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ProcessingJobSnapshot {
  id: string;
  documentId: string;
  status: JobStatusValue;
  statusLabel: string;
  routePath: string | null;
  routeReason: string | null;
  hasPartialFailure: boolean;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  document: {
    id: string;
    title: string;
    originalFilename: string;
    type: DocumentFormat;
    sizeBytes: number;
    pageCount: number;
    requiresVisionOcr: boolean;
    scanQuality: "HIGH" | "MEDIUM" | "LOW" | null;
    qualityRating: DocumentQualityRating | null;
    diagnostics: DocumentDiagnostic[];
    manualNotes: string | null;
    status: string;
  };
  steps: ProcessingStepSnapshot[];
}
