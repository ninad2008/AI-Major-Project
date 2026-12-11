import type { DocumentFormat } from "@/lib/upload-validation";

export interface SourceUnitView {
  id: string;
  unitIndex: number;
  unitLabel: string;
  textContent: string;
  htmlContent: string | null;
  metadata: Record<string, unknown> | null;
}

export interface ActiveSourceReference {
  location: string;
  region?: string;
  quote?: string;
  pageNumber?: number;
}

export interface ViewerDocumentInfo {
  id: string;
  title: string;
  originalFilename: string;
  type: DocumentFormat;
  pageCount: number;
  requiresVisionOcr: boolean;
  scanQuality: "HIGH" | "MEDIUM" | "LOW" | null;
}

export function extractUnitNumberFromLocation(location?: string): number | undefined {
  if (!location) return undefined;
  const match = location.match(/\d+/);
  if (!match) return undefined;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : undefined;
}
