import type { DocumentFormat } from "@/lib/upload-validation";
import type { DocumentDiagnostic, DocumentQualityRating } from "@/lib/document-quality";

export type ScanQuality = "HIGH" | "MEDIUM" | "LOW";

export interface ParsedSourceUnit {
  unitIndex: number;
  unitLabel: string;
  textContent: string;
  htmlContent?: string;
  metadata?: Record<string, unknown>;
}

export interface ExtractedEmbeddedImage {
  sourceUnitIndex?: number;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  width?: number;
  height?: number;
}

export interface ParsedDocumentMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  createdAt?: string;
  modifiedAt?: string;
  wordCount: number;
  characterCount: number;
  pageCount: number;
  embeddedImageCount: number;
  averageCharsPerPage?: number;
  lowTextPageCount?: number;
  ocrReason?: string;
  width?: number;
  height?: number;
  rotationDegrees?: number;
  [key: string]: unknown;
}

export interface ParsedDocumentResult {
  type: DocumentFormat;
  pageCount: number;
  requiresVisionOcr: boolean;
  scanQuality: ScanQuality | null;
  qualityRating: DocumentQualityRating;
  diagnostics: DocumentDiagnostic[];
  units: ParsedSourceUnit[];
  embeddedImages: ExtractedEmbeddedImage[];
  metadata: ParsedDocumentMetadata;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function countMeaningfulChars(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]/gu);
  return matches ? matches.length : 0;
}
