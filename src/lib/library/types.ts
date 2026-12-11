import type { DocumentQualityRating } from "@/lib/document-quality";

export interface LibraryCollectionOption {
  id: string;
  name: string;
  color: string;
  documentCount: number;
}

export interface LibraryDocumentDTO {
  id: string;
  title: string;
  originalFilename: string;
  type: "PDF" | "DOCX" | "PPTX" | "IMAGE";
  sizeBytes: number;
  pageCount: number;
  status: string;
  requiresVisionOcr: boolean;
  qualityRating: DocumentQualityRating | null;
  collection: { id: string; name: string; color: string } | null;
  tags: string[];
  shortSummary: string | null;
  keyPointsCount: number;
  deadlinesCount: number;
  verifiedCount: number;
  needsReviewCount: number;
  totalCitations: number;
  sourceUnitsCount: number;
  embeddedAssetsCount: number;
  createdAt: string;
  matchSnippet: string | null;
}

export interface LibraryQueryFilters {
  q?: string;
  type?: string;
  course?: string;
  quality?: string;
  dateRange?: "ALL" | "24H" | "7D" | "30D";
  tag?: string;
  sort?: "newest" | "oldest" | "title";
}

export interface DashboardReviewItem {
  id: string;
  kind: "citation" | "document";
  documentId: string;
  documentTitle: string;
  severity: "HIGH" | "MEDIUM";
  badgeLabel: string;
  detail: string;
  location: string;
  createdAt: string;
}

export interface DashboardSummaryDTO {
  stats: {
    totalDocuments: number;
    readyDocuments: number;
    processingDocuments: number;
    failedDocuments: number;
    totalCollections: number;
    textRoutedCount: number;
    visionRoutedCount: number;
    avgProcessingMs: number | null;
    verifiedCitations: number;
    totalCitations: number;
    needsReviewCount: number;
    automationExports: number;
  };
  recentDocuments: LibraryDocumentDTO[];
  reviewItems: DashboardReviewItem[];
  collections: LibraryCollectionOption[];
}
